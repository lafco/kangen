//! Campo de texto do cliente nativo.
//!
//! O gpui não publica o editor do Zed, então a edição é feita aqui: o texto
//! chega pelo `EntityInputHandler` (IME, composição, acentos via teclado do
//! sistema) e as teclas de controle vêm por `actions`, como no exemplo
//! `crates/gpui/examples/input.rs` do próprio gpui.
//!
//! Multilinha é feito à mão: cada linha é um `ShapedLine`, sem quebra
//! automática (linha longa é recortada). O que a tela precisa — título, notas,
//! data — cabe nisso.

use std::ops::Range;

use gpui::prelude::*;
use gpui::{
    App, Bounds, ClipboardItem, Context, CursorStyle, Element, ElementId, ElementInputHandler,
    Entity, EntityInputHandler, EventEmitter, FocusHandle, Focusable, GlobalElementId, Hsla,
    InspectorElementId, IntoElement, KeyBinding, LayoutId, MouseButton, MouseDownEvent,
    MouseMoveEvent, MouseUpEvent, PaintQuad, Pixels, Render, ShapedLine, SharedString, Style,
    TextRun, UTF16Selection, UnderlineStyle, Window, div, fill, point, px, relative, size,
};
use unicode_segmentation::UnicodeSegmentation as _;

use crate::theme;

/// Ações de teclado do campo. Vivem num contexto `TextInput` para não
/// dispararem nos atalhos globais do app.
pub mod actions {
    use gpui::actions;

    actions!(
        kangen_text_input,
        [
            Backspace,
            Delete,
            Left,
            Right,
            Up,
            Down,
            SelectLeft,
            SelectRight,
            SelectUp,
            SelectDown,
            SelectAll,
            Home,
            End,
            Paste,
            Cut,
            Copy,
        ]
    );
}

pub use actions::*;

/// Teclas do campo, para o `bind_keys` do app.
pub fn key_bindings() -> Vec<KeyBinding> {
    let context = Some("TextInput");
    vec![
        KeyBinding::new("backspace", Backspace, context),
        KeyBinding::new("delete", Delete, context),
        KeyBinding::new("left", Left, context),
        KeyBinding::new("right", Right, context),
        KeyBinding::new("up", Up, context),
        KeyBinding::new("down", Down, context),
        KeyBinding::new("shift-left", SelectLeft, context),
        KeyBinding::new("shift-right", SelectRight, context),
        KeyBinding::new("shift-up", SelectUp, context),
        KeyBinding::new("shift-down", SelectDown, context),
        KeyBinding::new("home", Home, context),
        KeyBinding::new("end", End, context),
        KeyBinding::new("cmd-a", SelectAll, context),
        KeyBinding::new("ctrl-a", SelectAll, context),
        KeyBinding::new("cmd-c", Copy, context),
        KeyBinding::new("ctrl-c", Copy, context),
        KeyBinding::new("cmd-x", Cut, context),
        KeyBinding::new("ctrl-x", Cut, context),
        KeyBinding::new("cmd-v", Paste, context),
        KeyBinding::new("ctrl-v", Paste, context),
    ]
}

/// Emitido a cada mudança de conteúdo, para a tela reagir.
#[derive(Debug, Clone, Copy)]
pub struct TextChanged;

pub struct TextInput {
    focus_handle: FocusHandle,
    content: String,
    /// Sempre normalizada (`start <= end`); o cursor é `end` ou `start`
    /// conforme `reversed`.
    selection: Range<usize>,
    reversed: bool,
    marked_range: Option<Range<usize>>,
    multiline: bool,
    /// Identidade do campo no frame (usada no id do elemento).
    name: SharedString,
    placeholder: SharedString,
    font_size: Pixels,
    line_height: Pixels,
    /// Último layout, para o gpui traduzir coordenada de mouse em índice.
    last_lines: Vec<ShapedLine>,
    last_bounds: Option<Bounds<Pixels>>,
    /// Primeira linha visível (rolagem vertical do texto).
    first_line: usize,
    is_selecting: bool,
}

impl EventEmitter<TextChanged> for TextInput {}

impl TextInput {
    pub fn new(
        name: impl Into<SharedString>,
        placeholder: impl Into<SharedString>,
        content: impl Into<SharedString>,
        multiline: bool,
        cx: &mut Context<Self>,
    ) -> Self {
        let content = content.into().to_string();
        let font_size = theme::metrics::font();
        let cursor = content.len();
        Self {
            focus_handle: cx.focus_handle(),
            content,
            selection: cursor..cursor,
            reversed: false,
            marked_range: None,
            multiline,
            name: name.into(),
            placeholder: placeholder.into(),
            font_size,
            line_height: font_size * 1.45,
            last_lines: Vec::new(),
            last_bounds: None,
            first_line: 0,
            is_selecting: false,
        }
    }

    pub fn content(&self) -> String {
        self.content.clone()
    }

    pub fn set_content(&mut self, text: impl Into<String>, cx: &mut Context<Self>) {
        self.content = text.into();
        let end = self.content.len();
        self.selection = end..end;
        self.reversed = false;
        self.marked_range = None;
        cx.notify();
    }

    /// Dá foco sem mexer no cursor (navegação por Tab).
    pub fn focus_only(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        window.focus(&self.focus_handle);
        cx.notify();
    }

    /// Insere uma quebra de linha no cursor (só faz sentido em multilinha).
    pub fn insert_newline(&mut self, cx: &mut Context<Self>) {
        if !self.multiline {
            return;
        }
        let range = self.selection.clone();
        self.replace(range, "\n", cx);
    }

    /// Coloca o cursor no fim e pede foco (usado ao abrir a modal).
    pub fn focus_end(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let end = self.content.len();
        self.selection = end..end;
        self.reversed = false;
        window.focus(&self.focus_handle);
        cx.notify();
    }

    fn cursor_offset(&self) -> usize {
        if self.reversed {
            self.selection.start
        } else {
            self.selection.end
        }
    }

    fn move_to(&mut self, offset: usize, cx: &mut Context<Self>) {
        let offset = offset.min(self.content.len());
        self.selection = offset..offset;
        self.reversed = false;
        cx.notify();
    }

    fn select_to(&mut self, offset: usize, cx: &mut Context<Self>) {
        let offset = offset.min(self.content.len());
        if self.reversed {
            self.selection.start = offset;
        } else {
            self.selection.end = offset;
        }
        if self.selection.end < self.selection.start {
            std::mem::swap(&mut self.selection.start, &mut self.selection.end);
            self.reversed = !self.reversed;
        }
        cx.notify();
    }

    /// Início da linha lógica que contém `offset`.
    fn line_start(&self, offset: usize) -> usize {
        self.content[..offset.min(self.content.len())]
            .rfind('\n')
            .map(|index| index + 1)
            .unwrap_or(0)
    }

    fn line_end(&self, offset: usize) -> usize {
        let offset = offset.min(self.content.len());
        self.content[offset..]
            .find('\n')
            .map(|index| offset + index)
            .unwrap_or(self.content.len())
    }

    fn previous_boundary(&self, offset: usize) -> usize {
        self.content
            .grapheme_indices(true)
            .rev()
            .find_map(|(index, _)| (index < offset).then_some(index))
            .unwrap_or(0)
    }

    fn next_boundary(&self, offset: usize) -> usize {
        self.content
            .grapheme_indices(true)
            .find_map(|(index, _)| (index > offset).then_some(index))
            .unwrap_or(self.content.len())
    }

    /// Sobe/desce uma linha lógica mantendo a coluna visual aproximada.
    fn move_vertical(&mut self, direction: i32, extend: bool, cx: &mut Context<Self>) {
        let cursor = self.cursor_offset();
        let (column_x, line) = match self.caret_position(cursor) {
            Some(found) => found,
            None => return,
        };
        let target_line = line as i32 + direction;
        if target_line < 0 {
            return;
        }
        let target_line = target_line as usize;
        if target_line >= self.last_lines.len() {
            return;
        }
        let layout = &self.last_lines[target_line];
        let local = layout.closest_index_for_x(column_x);
        let offset = self
            .line_bounds()
            .get(target_line)
            .map(|(start, _)| *start)
            .unwrap_or(0)
            + local;
        if extend {
            self.select_to(offset, cx);
        } else {
            self.move_to(offset, cx);
        }
    }

    /// `(x do cursor dentro da linha, índice da linha)`.
    fn caret_position(&self, offset: usize) -> Option<(Pixels, usize)> {
        let bounds = self.line_bounds();
        let index = bounds
            .iter()
            .position(|(start, end)| offset >= *start && offset <= *end)?;
        let (start, _) = bounds[index];
        let layout = self.last_lines.get(index)?;
        Some((layout.x_for_index(offset - start), index))
    }

    /// Faixas `[início, fim)` de cada linha lógica, sem o `\n`.
    fn line_bounds(&self) -> Vec<(usize, usize)> {
        let mut bounds = Vec::new();
        let mut start = 0;
        for line in self.content.split('\n') {
            let end = start + line.len();
            bounds.push((start, end));
            start = end + 1;
        }
        if bounds.is_empty() {
            bounds.push((0, 0));
        }
        bounds
    }

    fn range_to_utf16(&self, range: &Range<usize>) -> Range<usize> {
        self.offset_to_utf16(range.start)..self.offset_to_utf16(range.end)
    }

    fn range_from_utf16(&self, range: &Range<usize>) -> Range<usize> {
        self.offset_from_utf16(range.start)..self.offset_from_utf16(range.end)
    }

    fn offset_to_utf16(&self, offset: usize) -> usize {
        self.content[..offset.min(self.content.len())]
            .encode_utf16()
            .count()
    }

    fn offset_from_utf16(&self, offset: usize) -> usize {
        let mut utf8 = 0;
        let mut utf16 = 0;
        for character in self.content.chars() {
            if utf16 >= offset {
                break;
            }
            utf16 += character.len_utf16();
            utf8 += character.len_utf8();
        }
        utf8
    }

    fn backspace(&mut self, _: &Backspace, _window: &mut Window, cx: &mut Context<Self>) {
        if self.selection.is_empty() {
            let previous = self.previous_boundary(self.cursor_offset());
            if previous == self.cursor_offset() {
                return;
            }
            self.selection = previous..self.cursor_offset();
            self.reversed = false;
        }
        let range = self.selection.clone();
        self.replace(range, "", cx);
    }

    fn delete(&mut self, _: &Delete, _window: &mut Window, cx: &mut Context<Self>) {
        if self.selection.is_empty() {
            let next = self.next_boundary(self.cursor_offset());
            if next == self.cursor_offset() {
                return;
            }
            self.selection = self.cursor_offset()..next;
            self.reversed = false;
        }
        let range = self.selection.clone();
        self.replace(range, "", cx);
    }

    fn left(&mut self, _: &Left, _window: &mut Window, cx: &mut Context<Self>) {
        if self.selection.is_empty() {
            let offset = self.previous_boundary(self.cursor_offset());
            self.move_to(offset, cx);
        } else {
            let start = self.selection.start;
            self.move_to(start, cx);
        }
    }

    fn right(&mut self, _: &Right, _window: &mut Window, cx: &mut Context<Self>) {
        if self.selection.is_empty() {
            let offset = self.next_boundary(self.cursor_offset());
            self.move_to(offset, cx);
        } else {
            let end = self.selection.end;
            self.move_to(end, cx);
        }
    }

    fn up(&mut self, _: &Up, _window: &mut Window, cx: &mut Context<Self>) {
        self.move_vertical(-1, false, cx);
    }

    fn down(&mut self, _: &Down, _window: &mut Window, cx: &mut Context<Self>) {
        self.move_vertical(1, false, cx);
    }

    fn select_left(&mut self, _: &SelectLeft, _window: &mut Window, cx: &mut Context<Self>) {
        let offset = self.previous_boundary(self.cursor_offset());
        self.select_to(offset, cx);
    }

    fn select_right(&mut self, _: &SelectRight, _window: &mut Window, cx: &mut Context<Self>) {
        let offset = self.next_boundary(self.cursor_offset());
        self.select_to(offset, cx);
    }

    fn select_up(&mut self, _: &SelectUp, _window: &mut Window, cx: &mut Context<Self>) {
        self.move_vertical(-1, true, cx);
    }

    fn select_down(&mut self, _: &SelectDown, _window: &mut Window, cx: &mut Context<Self>) {
        self.move_vertical(1, true, cx);
    }

    fn select_all(&mut self, _: &SelectAll, _window: &mut Window, cx: &mut Context<Self>) {
        let end = self.content.len();
        self.selection = 0..end;
        self.reversed = false;
        cx.notify();
    }

    fn home(&mut self, _: &Home, _window: &mut Window, cx: &mut Context<Self>) {
        let offset = self.line_start(self.cursor_offset());
        self.move_to(offset, cx);
    }

    fn end(&mut self, _: &End, _window: &mut Window, cx: &mut Context<Self>) {
        let offset = self.line_end(self.cursor_offset());
        self.move_to(offset, cx);
    }

    fn copy(&mut self, _: &Copy, _window: &mut Window, cx: &mut Context<Self>) {
        if !self.selection.is_empty() {
            cx.write_to_clipboard(ClipboardItem::new_string(
                self.content[self.selection.clone()].to_string(),
            ));
        }
    }

    fn cut(&mut self, _: &Cut, _window: &mut Window, cx: &mut Context<Self>) {
        if !self.selection.is_empty() {
            cx.write_to_clipboard(ClipboardItem::new_string(
                self.content[self.selection.clone()].to_string(),
            ));
            let range = self.selection.clone();
            self.replace(range, "", cx);
        }
    }

    fn paste(&mut self, _: &Paste, _window: &mut Window, cx: &mut Context<Self>) {
        if let Some(text) = cx.read_from_clipboard().and_then(|item| item.text()) {
            let text = if self.multiline {
                text
            } else {
                text.replace('\n', " ")
            };
            let range = self.selection.clone();
            self.replace(range, &text, cx);
        }
    }

    /// Substitui `range` por `text`, deixa o cursor no fim do texto inserido e
    /// avisa a tela.
    fn replace(&mut self, range: Range<usize>, text: &str, cx: &mut Context<Self>) {
        self.content = format!(
            "{}{}{}",
            &self.content[..range.start],
            text,
            &self.content[range.end..]
        );
        let cursor = range.start + text.len();
        self.selection = cursor..cursor;
        self.reversed = false;
        self.marked_range = None;
        cx.emit(TextChanged);
        cx.notify();
    }

    fn on_mouse_down(
        &mut self,
        event: &MouseDownEvent,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        window.focus(&self.focus_handle);
        self.is_selecting = true;
        let offset = self.index_for_mouse_position(event.position);
        if event.modifiers.shift {
            self.select_to(offset, cx);
        } else {
            self.move_to(offset, cx);
        }
    }

    fn on_mouse_up(&mut self, _: &MouseUpEvent, _window: &mut Window, _cx: &mut Context<Self>) {
        self.is_selecting = false;
    }

    fn on_mouse_move(
        &mut self,
        event: &MouseMoveEvent,
        _window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if self.is_selecting {
            let offset = self.index_for_mouse_position(event.position);
            self.select_to(offset, cx);
        }
    }

    fn index_for_mouse_position(&self, position: gpui::Point<Pixels>) -> usize {
        let (Some(bounds), false) = (self.last_bounds.as_ref(), self.last_lines.is_empty()) else {
            return 0;
        };
        let local_y =
            (position.y - bounds.top() + self.first_line as f32 * self.line_height).max(px(0.));
        let line = (local_y / self.line_height) as usize;
        let line = line.min(self.last_lines.len().saturating_sub(1));
        let bounds_of_line = self.line_bounds().get(line).copied().unwrap_or((0, 0));
        let local_x = (position.x - bounds.left()).max(px(0.));
        let local_index = self
            .last_lines
            .get(line)
            .map(|layout| layout.closest_index_for_x(local_x))
            .unwrap_or(0);
        (bounds_of_line.0 + local_index).min(bounds_of_line.1)
    }
}

impl EntityInputHandler for TextInput {
    fn text_for_range(
        &mut self,
        range_utf16: Range<usize>,
        actual_range: &mut Option<Range<usize>>,
        _window: &mut Window,
        _cx: &mut Context<Self>,
    ) -> Option<String> {
        let range = self.range_from_utf16(&range_utf16);
        let range = range.start.min(self.content.len())..range.end.min(self.content.len());
        actual_range.replace(self.range_to_utf16(&range));
        Some(self.content[range].to_string())
    }

    fn selected_text_range(
        &mut self,
        _ignore_disabled_input: bool,
        _window: &mut Window,
        _cx: &mut Context<Self>,
    ) -> Option<UTF16Selection> {
        Some(UTF16Selection {
            range: self.range_to_utf16(&self.selection),
            reversed: self.reversed,
        })
    }

    fn marked_text_range(
        &self,
        _window: &mut Window,
        _cx: &mut Context<Self>,
    ) -> Option<Range<usize>> {
        self.marked_range
            .as_ref()
            .map(|range| self.range_to_utf16(range))
    }

    fn unmark_text(&mut self, _window: &mut Window, cx: &mut Context<Self>) {
        self.marked_range = None;
        cx.notify();
    }

    fn replace_text_in_range(
        &mut self,
        range_utf16: Option<Range<usize>>,
        text: &str,
        _window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let range = range_utf16
            .as_ref()
            .map(|range| self.range_from_utf16(range))
            .or_else(|| self.marked_range.clone())
            .unwrap_or_else(|| self.selection.clone());
        let text = if self.multiline {
            text.to_string()
        } else {
            text.replace('\n', " ")
        };
        self.replace(range, &text, cx);
    }

    fn replace_and_mark_text_in_range(
        &mut self,
        range_utf16: Option<Range<usize>>,
        text: &str,
        new_selected_range_utf16: Option<Range<usize>>,
        _window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let range = range_utf16
            .as_ref()
            .map(|range| self.range_from_utf16(range))
            .or_else(|| self.marked_range.clone())
            .unwrap_or_else(|| self.selection.clone());
        self.replace(range.clone(), text, cx);
        if !text.is_empty() {
            self.marked_range = Some(range.start..range.start + text.len());
        }
        if let Some(selected) = new_selected_range_utf16 {
            let start = self.offset_from_utf16(selected.start);
            let end = self.offset_from_utf16(selected.end);
            self.selection = (range.start + start)..(range.start + end);
        }
        cx.notify();
    }

    fn bounds_for_range(
        &mut self,
        range_utf16: Range<usize>,
        bounds: Bounds<Pixels>,
        _window: &mut Window,
        _cx: &mut Context<Self>,
    ) -> Option<Bounds<Pixels>> {
        let range = self.range_from_utf16(&range_utf16);
        let (x, line) = self.caret_position(range.start)?;
        let top = bounds.top() + line as f32 * self.line_height
            - self.first_line as f32 * self.line_height;
        Some(Bounds::new(
            point(bounds.left() + x, top),
            size(px(2.), self.line_height),
        ))
    }

    fn character_index_for_point(
        &mut self,
        point: gpui::Point<Pixels>,
        _window: &mut Window,
        _cx: &mut Context<Self>,
    ) -> Option<usize> {
        Some(self.offset_to_utf16(self.index_for_mouse_position(point)))
    }
}

impl Focusable for TextInput {
    fn focus_handle(&self, _cx: &App) -> FocusHandle {
        self.focus_handle.clone()
    }
}

/// Elemento que desenha o texto: precisa das próprias `bounds` no paint, então
/// é um `Element` e não um `div`.
struct InputElement {
    input: Entity<TextInput>,
}

struct Prepaint {
    lines: Vec<ShapedLine>,
    selections: Vec<PaintQuad>,
    caret: Option<PaintQuad>,
    first_line: usize,
    line_height: Pixels,
}

impl IntoElement for InputElement {
    type Element = Self;

    fn into_element(self) -> Self::Element {
        self
    }
}

impl Element for InputElement {
    type RequestLayoutState = ();
    type PrepaintState = Prepaint;

    fn id(&self) -> Option<ElementId> {
        None
    }

    fn source_location(&self) -> Option<&'static std::panic::Location<'static>> {
        None
    }

    fn request_layout(
        &mut self,
        _id: Option<&GlobalElementId>,
        _inspector_id: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, Self::RequestLayoutState) {
        let input = self.input.read(cx);
        let line_count = if input.multiline {
            input.content.split('\n').count().max(1)
        } else {
            1
        };
        let mut style = Style::default();
        style.size.width = relative(1.).into();
        style.size.height = (input.line_height * line_count as f32).into();
        (window.request_layout(style, [], cx), ())
    }

    fn prepaint(
        &mut self,
        _id: Option<&GlobalElementId>,
        _inspector_id: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        _request_layout: &mut Self::RequestLayoutState,
        window: &mut Window,
        cx: &mut App,
    ) -> Self::PrepaintState {
        let input = self.input.read(cx);
        let font_size = input.font_size;
        let line_height = input.line_height;
        let color: Hsla = theme::text().into();
        let muted: Hsla = theme::muted().into();
        let selection_color: Hsla = theme::accent().into();

        let lines: Vec<ShapedLine> = if input.content.is_empty() {
            let placeholder = input.placeholder.to_string();
            let run = TextRun {
                len: placeholder.len(),
                font: window.text_style().font(),
                color: muted,
                background_color: None,
                underline: None,
                strikethrough: None,
            };
            vec![
                window
                    .text_system()
                    .shape_line(placeholder.into(), font_size, &[run], None),
            ]
        } else {
            input
                .content
                .split('\n')
                .map(|line| {
                    let run = TextRun {
                        len: line.len(),
                        font: window.text_style().font(),
                        color,
                        background_color: None,
                        underline: None,
                        strikethrough: None,
                    };
                    let runs = match input.marked_range.as_ref() {
                        Some(marked) if !line.is_empty() => {
                            let mut runs = Vec::new();
                            if marked.start > 0 {
                                runs.push(TextRun {
                                    len: marked.start.min(line.len()),
                                    ..run.clone()
                                });
                            }
                            let marked_len = marked
                                .end
                                .min(line.len())
                                .saturating_sub(marked.start.min(line.len()));
                            if marked_len > 0 {
                                runs.push(TextRun {
                                    len: marked_len,
                                    underline: Some(UnderlineStyle {
                                        color: Some(run.color),
                                        thickness: px(1.),
                                        wavy: false,
                                    }),
                                    ..run.clone()
                                });
                            }
                            if marked.end < line.len() {
                                runs.push(TextRun {
                                    len: line.len() - marked.end,
                                    ..run.clone()
                                });
                            }
                            runs
                        }
                        _ => vec![run],
                    };
                    window
                        .text_system()
                        .shape_line(line.to_string().into(), font_size, &runs, None)
                })
                .collect()
        };

        let line_bounds = input.line_bounds();
        let caret_offset = input.cursor_offset();

        // Rolagem vertical: garante que a linha do cursor apareça.
        let visible = ((bounds.size.height / line_height).floor() as usize).max(1);
        let caret_line = line_bounds
            .iter()
            .position(|(start, end)| caret_offset >= *start && caret_offset <= *end)
            .unwrap_or(0);
        let first_line = if caret_line >= input.first_line + visible {
            caret_line + 1 - visible
        } else if caret_line < input.first_line {
            caret_line
        } else {
            input.first_line.min(lines.len().saturating_sub(1))
        };

        let origin_y = |line: usize| {
            bounds.top() + line as f32 * line_height - first_line as f32 * line_height
        };

        // Seleção: um retângulo por linha. Quando o range atravessa o `\n`, a
        // linha inteira fica marcada até o fim.
        let mut selections = Vec::new();
        if !input.selection.is_empty() {
            for (index, (start, end)) in line_bounds.iter().enumerate() {
                if input.selection.end <= *start && !(index == 0 && *start == 0) {
                    break;
                }
                if input.selection.start > *end {
                    continue;
                }
                let from = input.selection.start.max(*start);
                let to = input.selection.end.min(*end);
                let layout = &lines[index];
                let start_x = layout.x_for_index(from - start);
                let end_x = if input.selection.end > *end {
                    layout.width
                } else {
                    layout.x_for_index(to - start)
                };
                if end_x > start_x {
                    selections.push(fill(
                        Bounds::from_corners(
                            point(bounds.left() + start_x, origin_y(index)),
                            point(bounds.left() + end_x, origin_y(index) + line_height),
                        ),
                        selection_color.alpha(0.28),
                    ));
                }
            }
        }

        let caret = input.selection.is_empty().then(|| {
            let (start, _) = line_bounds.get(caret_line).copied().unwrap_or((0, 0));
            let x = lines
                .get(caret_line)
                .map(|layout| layout.x_for_index(caret_offset - start))
                .unwrap_or(px(0.));
            fill(
                Bounds::new(
                    point(bounds.left() + x, origin_y(caret_line)),
                    size(px(1.5), line_height),
                ),
                theme::accent(),
            )
        });

        Prepaint {
            lines,
            selections,
            caret,
            first_line,
            line_height,
        }
    }

    fn paint(
        &mut self,
        _id: Option<&GlobalElementId>,
        _inspector_id: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        _request_layout: &mut Self::RequestLayoutState,
        prepaint: &mut Self::PrepaintState,
        window: &mut Window,
        cx: &mut App,
    ) {
        let focus_handle = self.input.read(cx).focus_handle.clone();
        window.handle_input(
            &focus_handle,
            ElementInputHandler::new(bounds, self.input.clone()),
            cx,
        );

        for quad in prepaint.selections.drain(..) {
            window.paint_quad(quad);
        }

        let origin_y = |line: usize| {
            bounds.top() + line as f32 * prepaint.line_height
                - prepaint.first_line as f32 * prepaint.line_height
        };
        for (index, line) in prepaint.lines.iter().enumerate() {
            let y = origin_y(index);
            if y + prepaint.line_height < bounds.top() || y > bounds.bottom() {
                continue;
            }
            let _ = line.paint(point(bounds.left(), y), prepaint.line_height, window, cx);
        }

        if focus_handle.is_focused(window)
            && let Some(caret) = prepaint.caret.take()
        {
            window.paint_quad(caret);
        }

        let first_line = prepaint.first_line;
        let lines = std::mem::take(&mut prepaint.lines);
        self.input.update(cx, |input, _cx| {
            input.last_lines = lines;
            input.last_bounds = Some(bounds);
            input.first_line = first_line;
        });
    }
}

impl Render for TextInput {
    fn render(&mut self, _window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let focused = self.focus_handle.is_focused(_window);
        div()
            .id(gpui::ElementId::Name(
                format!("{}-{}", self.name, if focused { "on" } else { "off" }).into(),
            ))
            .key_context("TextInput")
            .track_focus(&self.focus_handle)
            .cursor(CursorStyle::IBeam)
            .w_full()
            .overflow_hidden()
            .on_action(cx.listener(Self::backspace))
            .on_action(cx.listener(Self::delete))
            .on_action(cx.listener(Self::left))
            .on_action(cx.listener(Self::right))
            .on_action(cx.listener(Self::up))
            .on_action(cx.listener(Self::down))
            .on_action(cx.listener(Self::select_left))
            .on_action(cx.listener(Self::select_right))
            .on_action(cx.listener(Self::select_up))
            .on_action(cx.listener(Self::select_down))
            .on_action(cx.listener(Self::select_all))
            .on_action(cx.listener(Self::home))
            .on_action(cx.listener(Self::end))
            .on_action(cx.listener(Self::copy))
            .on_action(cx.listener(Self::cut))
            .on_action(cx.listener(Self::paste))
            .on_mouse_down(MouseButton::Left, cx.listener(Self::on_mouse_down))
            .on_mouse_up(MouseButton::Left, cx.listener(Self::on_mouse_up))
            .on_mouse_up_out(MouseButton::Left, cx.listener(Self::on_mouse_up))
            .on_mouse_move(cx.listener(Self::on_mouse_move))
            .child(InputElement { input: cx.entity() })
    }
}
