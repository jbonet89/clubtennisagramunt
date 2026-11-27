"use client";

import { useState } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { IconBold, IconItalic, IconHeading, IconList, IconListNumbers, IconLink } from "@tabler/icons-react";
import type { eventCopy } from "@/messages/events";

type Copy = (typeof eventCopy)[keyof typeof eventCopy];

export function EventEditor({ initial, copy, onChange }: {
  initial: string;
  copy: Copy;
  onChange: (value: string) => void;
}) {
  const [link, setLink] = useState<string | null>(null);
  const editor = useEditor({
    extensions: [StarterKit.configure({
      heading: { levels: [2, 3] },
      code: false, codeBlock: false, horizontalRule: false,
      link: { openOnClick: false, autolink: false },
    })],
    immediatelyRender: false,
    content: initial,
    editorProps: { attributes: { "aria-labelledby": "event-description-label", role: "textbox", "aria-multiline": "true" } },
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
  });
  const active = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor?.isActive("bold"), italic: editor?.isActive("italic"),
      heading: editor?.isActive("heading", { level: 2 }),
      bullets: editor?.isActive("bulletList"), ordered: editor?.isActive("orderedList"),
      link: editor?.isActive("link"),
    }),
  });
  if (!editor) return null;

  const commands = [
    { label: copy.bold, icon: IconBold, pressed: active?.bold, run: () => editor.chain().focus().toggleBold().run() },
    { label: copy.italic, icon: IconItalic, pressed: active?.italic, run: () => editor.chain().focus().toggleItalic().run() },
    { label: copy.subhead, icon: IconHeading, pressed: active?.heading, run: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
    { label: copy.bullets, icon: IconList, pressed: active?.bullets, run: () => editor.chain().focus().toggleBulletList().run() },
    { label: copy.ordered, icon: IconListNumbers, pressed: active?.ordered, run: () => editor.chain().focus().toggleOrderedList().run() },
    { label: copy.link, icon: IconLink, pressed: active?.link || link !== null, run: () => setLink(link === null ? editor.getAttributes("link").href ?? "" : null) },
  ];

  return <div className="event-editor">
    <div className="event-editor-tools" role="group" aria-label={copy.description}>
      {commands.map(({ label, icon: Icon, pressed, run }) => (
        <button key={label} type="button" aria-label={label} aria-pressed={!!pressed} title={label} onClick={run}>
          <Icon size={18} aria-hidden="true" />
        </button>
      ))}
    </div>
    {link !== null && (
      <div className="event-editor-link">
        <input type="url" value={link} aria-label={copy.linkUrl} placeholder="https://" onChange={(event) => setLink(event.target.value)} />
        <button type="button" disabled={!/^(https?:\/\/|mailto:)/i.test(link)} onClick={() => {
          const chain = editor.chain().focus().extendMarkRange("link");
          if (editor.state.selection.empty && !editor.isActive("link")) {
            chain.insertContent({ type: "text", text: link, marks: [{ type: "link", attrs: { href: link } }] }).run();
          } else {
            chain.setLink({ href: link }).run();
          }
          setLink(null);
        }}>{copy.applyLink}</button>
        {active?.link && <button type="button" onClick={() => {
          editor.chain().focus().extendMarkRange("link").unsetLink().run();
          setLink(null);
        }}>{copy.unlink}</button>}
      </div>
    )}
    <EditorContent className="event-rich" editor={editor} />
  </div>;
}
