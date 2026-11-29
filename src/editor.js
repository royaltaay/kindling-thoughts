// The draft editor: Tiptap (ProseMirror) with rich text, native spell check and a decoration layer
// that underlines the words in your draft that cover an idea or theme. Matching lives in app.js; this
// module only turns the spans it returns into <mark> decorations, which never touch the document.
// Bundled to vendor/editor.js by `npm run build:editor`.
import { Editor, Extension } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Placeholder } from '@tiptap/extensions';
import Typography from '@tiptap/extension-typography';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

const key = new PluginKey('ideas');

// The draft as plain text, with each character mapped back to its position in the document.
function flatten(doc) {
  let text = ''; const at = [];
  doc.descendants((node, pos) => {
    if (node.isBlock && text.length && !text.endsWith('\n')) { text += '\n'; at.push(null); }
    if (node.isText) { for (let i = 0; i < node.text.length; i++) at.push(pos + i); text += node.text; }
    else if (node.type.name === 'hardBreak') { text += '\n'; at.push(null); }
  });
  return { text, at };
}

export function createEditor({ element, html, placeholder, decorate, onChange }) {
  const build = (doc) => {
    const { text, at } = flatten(doc);
    const decos = [];
    for (const sp of decorate(text)) {
      const from = at[sp.s], last = at[sp.e - 1];
      if (from == null || last == null) continue;
      decos.push(Decoration.inline(from, last + 1, { nodeName: 'mark', class: sp.cls || '', 'data-id': sp.id, style: `--c:${sp.color}` }));
    }
    return DecorationSet.create(doc, decos);
  };
  const Ideas = Extension.create({
    name: 'ideas',
    addProseMirrorPlugins: () => [new Plugin({
      key,
      state: {
        init: (_, state) => build(state.doc),
        apply: (tr, old, _o, state) => (tr.docChanged || tr.getMeta(key) ? build(state.doc) : old),
      },
      props: { decorations: (state) => key.getState(state) },
    })],
  });

  const editor = new Editor({
    element,
    content: html || '',
    extensions: [
      // No underline: it's reserved for links and for marking ideas, never for emphasis.
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, code: false, codeBlock: false, underline: false, link: { openOnClick: false, autolink: true } }),
      Placeholder.configure({ placeholder }),
      // Typesetter's punctuation as you type: curly quotes and apostrophes, -- to an em dash, ... to an ellipsis.
      // Arrows, fractions and symbol substitutions are off; they surprise more than they help in prose.
      Typography.configure({ oneHalf: false, oneQuarter: false, threeQuarters: false, plusMinus: false, notEqual: false, laquo: false, raquo: false, multiplication: false, superscriptTwo: false, superscriptThree: false, leftArrow: false, rightArrow: false, copyright: false, trademark: false, servicemark: false, registeredTrademark: false }),
      Ideas,
    ],
    editorProps: {
      attributes: { class: 'draft-editor', spellcheck: 'true', autocorrect: 'on', autocapitalize: 'sentences', 'aria-label': 'Your draft', role: 'textbox', 'aria-multiline': 'true' },
    },
    onUpdate: ({ editor: e }) => onChange(flatten(e.state.doc).text, e.getHTML()),
  });

  return {
    editor,
    refresh: () => editor.view.dispatch(editor.state.tr.setMeta(key, true)),
    text: () => flatten(editor.state.doc).text,
    html: () => editor.getHTML(),
    insert(words) {
      // Pad with a space on either side only where a word would otherwise run into it.
      const { from, to } = editor.state.selection, doc = editor.state.doc;
      const before = from > 1 ? doc.textBetween(from - 1, from, ' ', ' ') : '';
      const after = to < doc.content.size ? doc.textBetween(to, Math.min(to + 1, doc.content.size), ' ', ' ') : '';
      const lead = before && !/\s/.test(before) ? ' ' : '', tail = after && /[\p{L}\p{N}]/u.test(after) ? ' ' : '';
      editor.chain().focus().insertContent(lead + words + tail).run();
    },
  };
}
