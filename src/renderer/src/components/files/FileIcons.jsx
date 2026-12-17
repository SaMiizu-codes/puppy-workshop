// Little hand-drawn icons for the Files tab, in the Workshop's ink-outline style.

const Icon = ({ name, size = 22, children }) => (
  <svg className={`file-icon file-icon--${name}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    {children}
  </svg>
)

export const FolderIcon = ({ open = false }) => (
  <Icon name="folder">
    <path className="file-icon__back" d="M2.5 6.2a2 2 0 0 1 2-2h4.4l2.1 2.3h8.5a2 2 0 0 1 2 2v9.8a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2z" />
    {open ? (
      <path className="file-icon__front" d="M4.6 10.2h17.2l-2 9.1a1.6 1.6 0 0 1-1.6 1H4.4a1.5 1.5 0 0 1-1.5-1.8z" />
    ) : (
      <path className="file-icon__front" d="M2.5 9.4h19v8.9a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2z" />
    )}
  </Icon>
)

export const FileIcon = ({ size = 22 }) => (
  <Icon name="file" size={size}>
    <path className="file-icon__page" d="M6 2.6h8.2l4.6 4.6v13.2a1.2 1.2 0 0 1-1.2 1.2H6a1.2 1.2 0 0 1-1.2-1.2V3.8A1.2 1.2 0 0 1 6 2.6z" />
    <path className="file-icon__fold" d="M14.2 2.6v4.6h4.6" />
    <path className="file-icon__lines" d="M8 12h7.5M8 15.3h7.5M8 18.4h4.6" />
  </Icon>
)

export const LinkIcon = () => (
  <Icon name="link">
    <path className="file-icon__chain" d="M10.3 13.7a3.6 3.6 0 0 0 5.1 0l3-3a3.6 3.6 0 0 0-5.1-5.1l-1.2 1.2" />
    <path className="file-icon__chain" d="M13.7 10.3a3.6 3.6 0 0 0-5.1 0l-3 3a3.6 3.6 0 0 0 5.1 5.1l1.2-1.2" />
  </Icon>
)

/** The icon that fits a folder-listing entry. */
export function EntryIcon({ entry, open }) {
  if (entry.kind === 'folder') return <FolderIcon open={open} />
  if (entry.kind === 'link') return <LinkIcon />
  return <FileIcon />
}
