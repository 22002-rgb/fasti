import { Placeholder } from '@tiptap/extensions'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useEffect, useRef, useState } from 'react'
import { notesHtml } from '../../shared/notes'
import { Icon, type IconName } from './Icon'
import type { NotesProps } from './Notes'

const mac = /Mac/.test(navigator.platform)
const keys = (k: string) => (mac ? k.replace('Ctrl+', '⌘').replace('Shift+', '⇧') : k)

/** A page to write on: headings, bullets, numbers, quotes, links. It saves when you leave it. */
export default function Editor({ label, value, placeholder = 'Notes', onSave }: NotesProps) {
  const [link, setLink] = useState<string | null>(null)
  const saved = useRef(notesHtml(value))
  const save = useRef(onSave)
  save.current = onSave
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [3] }, code: false, codeBlock: false, horizontalRule: false, link: { openOnClick: false, defaultProtocol: 'https' } }),
      Placeholder.configure({ placeholder }),
    ],
    content: saved.current,
    editorProps: { attributes: { 'aria-label': label, role: 'textbox', 'aria-multiline': 'true', class: 'rich' } },
  })
  const commit = useRef(() => {})
  commit.current = () => {
    if (!editor) return
    const html = editor.isEmpty ? '' : editor.getHTML()
    if (html === saved.current) return
    saved.current = html
    save.current(html)
  }
  useEffect(() => {
    // What it opened with may be tidied by the editor, which is not a change.
    if (editor && !editor.isEmpty) saved.current = editor.getHTML()
    const leave = () => commit.current()
    const hide = () => document.hidden && leave()
    editor?.on('blur', leave)
    document.addEventListener('visibilitychange', hide)
    return () => {
      editor?.off('blur', leave)
      document.removeEventListener('visibilitychange', hide)
      leave()
    }
  }, [editor])
  useEffect(() => {
    // Changed on another device, or undone, while nobody is writing here.
    const next = notesHtml(value)
    if (!editor || editor.isFocused || next === saved.current) return
    editor.commands.setContent(next, { emitUpdate: false })
    saved.current = editor.isEmpty ? '' : editor.getHTML()
  }, [value, editor])

  const on = useEditorState({
    editor,
    selector: ({ editor: e }) => (!e?.isFocused ? null : {
      heading: !!e?.isActive('heading'), bold: !!e?.isActive('bold'), italic: !!e?.isActive('italic'), strike: !!e?.isActive('strike'),
      bullets: !!e?.isActive('bulletList'), numbers: !!e?.isActive('orderedList'), quote: !!e?.isActive('blockquote'), link: !!e?.isActive('link'),
    }),
  })
  if (!editor) return null
  const tool = (name: IconName, title: string, active: boolean | undefined, press: () => void) => (
    // The text stays selected, as the button never takes the keyboard away.
    <button type="button" aria-label={title.replace(/ \(.*/, '')} title={title} aria-pressed={active} onMouseDown={(e) => e.preventDefault()} onClick={press}><Icon name={name} /></button>
  )
  const setUrl = () => {
    const url = link?.trim()
    if (!url) editor.chain().focus().extendMarkRange('link').unsetLink().run()
    else {
      const href = /^(https?|mailto):/i.test(url) ? url : `https://${url}`
      if (editor.state.selection.empty && !editor.isActive('link'))
        editor.chain().focus().insertContent([{ type: 'text', text: url.replace(/^https?:\/\/(www\.)?/, ''), marks: [{ type: 'link', attrs: { href } }] }, { type: 'text', text: ' ' }]).run()
      else editor.chain().focus().extendMarkRange('link').setLink({ href }).run()
    }
    setLink(null)
  }
  return (
    <div className="editor">
      <div className="tools" role="toolbar" aria-label="Formatting">
        {tool('bullets', keys('Bullets (type - then space)'), on?.bullets, () => editor.chain().focus().toggleBulletList().run())}
        {tool('numbers', keys('Numbers (type 1. then space)'), on?.numbers, () => editor.chain().focus().toggleOrderedList().run())}
        {tool('heading', keys('Heading (type # then space)'), on?.heading, () => editor.chain().focus().toggleHeading({ level: 3 }).run())}
        {tool('bold', keys('Bold (Ctrl+B)'), on?.bold, () => editor.chain().focus().toggleBold().run())}
        {tool('italic', keys('Italic (Ctrl+I)'), on?.italic, () => editor.chain().focus().toggleItalic().run())}
        {tool('strike', keys('Cross out (Ctrl+Shift+S)'), on?.strike, () => editor.chain().focus().toggleStrike().run())}
        {tool('quote', keys('Quote (type > then space)'), on?.quote, () => editor.chain().focus().toggleBlockquote().run())}
        {tool('link', 'Link', on?.link, () => setLink(link === null ? editor.getAttributes('link').href ?? '' : null))}
      </div>
      {link !== null && (
        <input
          autoFocus type="text" className="link-box" aria-label="Link address" placeholder="Paste a link, then Enter" value={link} autoComplete="off" spellCheck={false}
          onChange={(e) => setLink(e.target.value)} onBlur={() => setLink(null)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); setUrl() }
            if (e.key === 'Escape') { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); setLink(null); editor.commands.focus() }
          }}
        />
      )}
      <EditorContent editor={editor} />
    </div>
  )
}
