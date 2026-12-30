/** One set of line icons, drawn to the same weight. */
const PATHS = {
  today: 'M4 6.5h16v13H4zM4 10.5h16M8.5 4v4M15.5 4v4M10 15h4',
  calendar: 'M4 6.5h16v13H4zM4 10.5h16M8.5 4v4M15.5 4v4',
  tasks: 'M4 7l1.5 1.5L8.5 5.5M4 16l1.5 1.5 3-3M12 7h8M12 16.5h8',
  goals: 'M6 20V4.5M6 5h11l-2.5 4L17 13H6',
  add: 'M12 5v14M5 12h14',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5L20 20',
  settings: 'M4 7.5h9M17 7.5h3M4 16.5h3M11 16.5h9M15 5.5v4M9 14.5v4',
  undo: 'M8.5 5L4.5 9l4 4M5 9h9a5 5 0 0 1 0 10h-4',
  back: 'M14.5 6l-6 6 6 6',
  next: 'M9.5 6l6 6-6 6',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  repeat: 'M5 11V9.5a3 3 0 0 1 3-3h10M15.5 4L18 6.5 15.5 9M19 13v1.5a3 3 0 0 1-3 3H6M8.5 20L6 17.5 8.5 15',
  project: 'M12 4l8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4',
  review: 'M5 19V9M10 19V5M15 19v-7M20 19V8',
  star: 'M12 4l2.45 5.05 5.55.77-4.03 3.88.98 5.5L12 16.56 7.05 19.2l.98-5.5L4 9.82l5.55-.77z',
  book: 'M12 7.5C10 6 7 5.5 4 6v12c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V6c-3-.5-6 0-8 1.5zM12 7.5v12',
  days: 'M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z',
  heading: 'M6.5 5.5v13M17.5 5.5v13M6.5 12h11',
  bold: 'M8 5.5h5a3.2 3.2 0 0 1 0 6.4H8zM8 11.9h6a3.3 3.3 0 0 1 0 6.6H8z',
  italic: 'M10.5 5.5h6M7.5 18.5h6M13.7 5.5l-3.4 13',
  strike: 'M5 12h14M16 8c-.4-1.6-1.9-2.5-4-2.5-2.4 0-4 1.1-4 2.9 0 .6.2 1.2.6 1.6M8 16c.5 1.6 2 2.5 4.2 2.5 2.4 0 4-1.1 4-3 0-.5-.1-.9-.3-1.3',
  bullets: 'M5 7h.01M5 12h.01M5 17h.01M9.5 7H20M9.5 12H20M9.5 17H20',
  numbers: 'M4.5 5.8L6 5v5M4.3 14.3c.5-1 2.4-.9 2.4.4 0 1-2.4 2-2.4 3.3h2.6M10.5 7.5H20M10.5 16.5H20',
  quote: 'M6 5.5v13M10.5 8H20M10.5 12H20M10.5 16h6',
  link: 'M10.5 13.5a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1.2 1.2M13.5 10.5a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1.2-1.2',
  up: 'M6 14.5l6-6 6 6',
  down: 'M6 9.5l6 6 6-6',
  edit: 'M5 19l1-4L16.5 4.5l3 3L9 18z',
  trash: 'M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7',
  bell: 'M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5M4.5 16.5h15M10.5 19.5h3',
  check: 'M5 12.5l4.5 4.5L19 7.5',
} as const
export type IconName = keyof typeof PATHS

export const Icon = ({ name }: { name: IconName }) => (
  <svg
    className="icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={name === 'more' ? 2.6 : 1.6}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={PATHS[name]} />
  </svg>
)
