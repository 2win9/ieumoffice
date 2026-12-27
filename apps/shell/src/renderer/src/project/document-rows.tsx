import {
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react'
import { projectFullTime, projectRelativeTime } from '@genoffice/ui'
import type { DocumentRole, DocumentRow } from '@genoffice/project-store/bundle-api'
import { FileBadge } from '../Home'
import { useI18n } from '../locale'
import { generateEntryLabel } from '../generate/home-entry'
import { useProjectTabText } from '../i18n/project-tab'
import { folderOf } from './document-path'
import { REFUSALS } from './refusal'
import { RowMenu, type MenuPoint, type RowMenuItem } from './row-menu'
import type { ShowView } from './views'

/** What a row can have done to its document */
export interface DocumentActions {
  open: (path: string) => void
  preview: (path: string) => void
  reveal: (path: string) => void
  /** the window that makes a new document, with this one as its material */
  makeNew: (path: string) => void
  /** absent while the project's file cannot be changed */
  setRole?: (path: string, role: DocumentRole) => void
  /** absent while the project's folder cannot be written */
  hideFromAi?: (path: string) => void
  /** what the person says about a document that says something else */
  answerDiffers: (row: DocumentRow, answer: 'align' | 'keep') => void
  tryAgain: () => void
  onShow: ShowView
}

/** The shared item whose places the rows tell */
export interface Trace {
  id: string
  name: string
}

export interface DocumentRowsProps {
  rows: readonly DocumentRow[]
  role: DocumentRole
  /** the id of the heading that names the list */
  labelledBy: string
  actions: DocumentActions
  /** names of the shared items by their ids */
  sharedNames: ReadonlyMap<string, string>
  trace?: Trace | null
  /** rows the app moved here, told on the row */
  moved?: ReadonlySet<string>
  /** a row is being dragged, or not any more */
  onDrag: (dragged: { path: string; role: DocumentRole } | null) => void
  /** a last line in the same frame */
  children?: ReactNode
}

/** Files dragged inside this page; another page has no use for the type */
const DRAG_TYPE = 'application/x-genoffice-project-document'

const isInRow = (event: { target: EventTarget; currentTarget: EventTarget }): boolean =>
  event.target !== event.currentTarget

/**
 * One list of documents: one tab stop, the arrow keys between the rows, and Tab
 * from the row on to its buttons.
 */
export function DocumentRows(props: DocumentRowsProps): ReactElement {
  const { rows, role, actions } = props
  const tx = useProjectTabText('documents')
  const { lang } = useI18n()
  const list = useRef<HTMLUListElement>(null)
  const [current, setCurrent] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ row: DocumentRow; at: MenuPoint } | null>(null)
  const tabStop = rows.some((row) => row.path === current) ? current : rows[0]?.path

  const focusRow = (path: string | undefined): void => {
    const nodes = [...(list.current?.querySelectorAll<HTMLElement>('[role="row"]') ?? [])]
    nodes[rows.findIndex((row) => row.path === path)]?.focus()
  }

  const rowKeys = (event: KeyboardEvent, row: DocumentRow): void => {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
    const index = rows.indexOf(row)
    const steps: Record<string, number> = {
      ArrowDown: Math.min(index + 1, rows.length - 1),
      ArrowUp: Math.max(index - 1, 0),
      Home: 0,
      End: rows.length - 1,
    }
    const next = steps[event.key]
    if (next !== undefined) focusRow(rows[next]?.path)
    // these belong to the button when one in the row has the focus
    else if (isInRow(event)) return
    else if (event.key === 'Enter') actions.open(row.path)
    else if (event.key === ' ') actions.preview(row.path)
    else return
    event.preventDefault()
  }

  const openMenu = (event: MouseEvent<HTMLElement>, row: DocumentRow): void => {
    event.preventDefault()
    // the menu key has no place of its own to tell
    const byPointer = !!(event.nativeEvent as PointerEvent).pointerType || event.button === 2
    const box = event.currentTarget.getBoundingClientRect()
    const rightToLeft = document.documentElement.dir === 'rtl'
    setMenu({
      row,
      at: byPointer
        ? { x: event.clientX, y: event.clientY }
        : { x: rightToLeft ? box.right : box.left, y: box.bottom },
    })
  }

  const menuItems = ({ path }: DocumentRow): RowMenuItem[] => {
    const { setRole, hideFromAi } = actions
    const other: DocumentRole = role === 'made' ? 'reference' : 'made'
    return [
      { key: 'open', label: tx('open'), run: () => actions.open(path) },
      ...(setRole
        ? [
            {
              key: 'role',
              label: tx(other === 'made' ? 'toMade' : 'toReference'),
              run: () => setRole(path, other),
            },
          ]
        : []),
      ...(hideFromAi
        ? [{ key: 'hide', label: tx('hideFromAi'), run: () => hideFromAi(path) }]
        : []),
      {
        key: 'make',
        label: generateEntryLabel(lang, 'homeMakeFromFile'),
        run: () => actions.makeNew(path),
      },
      { key: 'reveal', label: tx('reveal'), run: () => actions.reveal(path) },
    ]
  }

  return (
    <div className="project-frame">
      {rows.length > 0 && (
        <ul ref={list} role="grid" aria-labelledby={props.labelledBy} className="project-rows">
          {rows.map((row) => (
            <li
              key={row.path}
              role="row"
              className="project-row"
              data-row={`document:${row.path}`}
              data-row-main=""
              tabIndex={row.path === tabStop ? 0 : -1}
              draggable={!!actions.setRole}
              onDragStart={(event) => {
                event.dataTransfer.setData(DRAG_TYPE, row.path)
                event.dataTransfer.effectAllowed = 'move'
                props.onDrag({ path: row.path, role })
              }}
              onDragEnd={() => props.onDrag(null)}
              onFocus={() => setCurrent(row.path)}
              onKeyDown={(event) => rowKeys(event, row)}
              onContextMenu={(event) => openMenu(event, row)}
              onDoubleClick={(event) => {
                if (!(event.target as Element).closest('button')) actions.open(row.path)
              }}
            >
              <RowContent
                {...props}
                row={row}
                reachable={row.path === tabStop}
                menuOpen={menu?.row.path === row.path}
                onMenu={(at) => setMenu({ row, at })}
              />
            </li>
          ))}
        </ul>
      )}
      {props.children}
      {menu && (
        <RowMenu
          at={menu.at}
          label={menu.row.name}
          items={menuItems(menu.row)}
          onClose={(refocus) => {
            setMenu(null)
            if (refocus) focusRow(menu.row.path)
          }}
        />
      )}
    </div>
  )
}

interface RowContentProps extends DocumentRowsProps {
  row: DocumentRow
  /** its buttons are in the tab order: the list has its tab stop on this row */
  reachable: boolean
  menuOpen: boolean
  onMenu: (at: MenuPoint) => void
}

function RowContent(props: RowContentProps): ReactElement {
  const { row, role, actions, trace, sharedNames, reachable } = props
  const { state } = row
  const tx = useProjectTabText('documents')
  const shell = useProjectTabText('shell')
  const { lang } = useI18n()
  const [deciding, setDeciding] = useState(false)
  const tabIndex = reachable ? 0 : -1
  const { setRole } = actions
  const folder = folderOf(row.path)
  const traced = trace ? (row.places[trace.id] ?? 0) : 0
  const refusal = state.kind === 'blocked' ? REFUSALS[state.why] : null
  const named = (label: string): string => `${label}: ${row.name}`

  const button = (label: string, run: () => void, more: object = {}): ReactElement => (
    <button
      type="button"
      className="project-button"
      tabIndex={tabIndex}
      aria-label={named(label)}
      onClick={run}
      {...more}
    >
      {label}
    </button>
  )

  return (
    <>
      <div role="gridcell" className="project-row-text">
        <span className="project-row-icon">
          <FileBadge ext={row.ext} size={role === 'made' ? 28 : 20} />
        </span>
        <div className="project-row-lines">
          <div className="project-row-name" title={row.path}>
            <span>{row.name}</span>
            {folder && <span className="project-faint"> {folder}</span>}
            {trace && traced > 0 && (
              <span className="project-trace">
                {' '}
                {tx('trace', { name: trace.name, count: traced })}
              </span>
            )}
          </div>
          {row.madeFrom.length > 0 && (
            <div className="project-row-sub">{madeFromText(tx, row.madeFrom)}</div>
          )}
          {refusal && <div className="project-row-sub">{tx(refusal.why)}</div>}
          {props.moved?.has(row.path) && (
            <div className="project-row-sub">
              <span>{tx('moved')}</span>
              {setRole && (
                <button
                  type="button"
                  className="project-link"
                  tabIndex={tabIndex}
                  aria-label={named(tx('toReferenceShort'))}
                  onClick={() => setRole(row.path, 'reference')}
                >
                  {tx('toReferenceShort')}
                </button>
              )}
            </div>
          )}
          {state.kind === 'differs' && deciding && (
            <div className="project-row-sub">
              {button(tx('differsAlign'), () => actions.answerDiffers(row, 'align'))}
              {button(tx('differsKeep'), () => actions.answerDiffers(row, 'keep'))}
            </div>
          )}
        </div>
      </div>
      <div role="gridcell" className="project-row-state">
        {row.changed > 0 && state.kind !== 'changed' && (
          <button
            type="button"
            className="project-link"
            tabIndex={tabIndex}
            aria-label={named(tx('changed', { count: row.changed }))}
            onClick={() => actions.onShow({ kind: 'changes', path: row.path })}
          >
            {tx('changed', { count: row.changed })}
          </button>
        )}
        {state.kind === 'blocked' && (
          <>
            <strong>{tx('blocked')}</strong>
            {refusal?.step === 'open' && button(tx('openDocument'), () => actions.open(row.path))}
            {refusal?.step === 'again' && button(shell('tryAgain'), actions.tryAgain)}
          </>
        )}
        {state.kind === 'old' && (
          <>
            <strong>{tx('old', { count: state.count })}</strong>
            {button(tx('showOld'), () => actions.onShow({ kind: 'align', path: row.path }))}
          </>
        )}
        {state.kind === 'differs' && (
          <>
            <strong>
              {tx('differs', {
                names: listText(
                  lang,
                  state.shared.map((id) => sharedNames.get(id) ?? id),
                ),
              })}
            </strong>
            {button(tx('differsAsk'), () => setDeciding((open) => !open), {
              'aria-expanded': deciding,
            })}
          </>
        )}
        {state.kind === 'changed' && (
          <>
            <strong>{tx('changed', { count: state.count })}</strong>
            {button(tx('confirm'), () => actions.onShow({ kind: 'changes', path: row.path }))}
          </>
        )}
        {state.kind === 'idle' && (
          <span title={projectFullTime(state.editedAt, lang)}>{editedText(tx, state, lang)}</span>
        )}
      </div>
      <div role="gridcell" className="project-row-more">
        <button
          type="button"
          className="project-icon-button"
          tabIndex={tabIndex}
          aria-label={tx('menu', { name: row.name })}
          aria-haspopup="menu"
          aria-expanded={props.menuOpen}
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect()
            const rightToLeft = document.documentElement.dir === 'rtl'
            props.onMenu({ x: rightToLeft ? box.right : box.left, y: box.bottom + 4 })
          }}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
            <circle cx="3.2" cy="8" r="1.35" />
            <circle cx="8" cy="8" r="1.35" />
            <circle cx="12.8" cy="8" r="1.35" />
          </svg>
        </button>
      </div>
    </>
  )
}

type DocumentsText = ReturnType<typeof useProjectTabText<'documents'>>

/** "yesterday", "Mar 1": when a document was last edited, or nothing if that is not known */
export function editedText(
  tx: DocumentsText,
  { editedAt }: { editedAt: string },
  lang: Parameters<typeof projectRelativeTime>[2],
): string {
  const when = projectRelativeTime(editedAt, Date.now(), lang)
  return when && tx('edited', { when })
}

const listText = (lang: string, names: readonly string[]): string =>
  new Intl.ListFormat(lang, { type: 'unit', style: 'short' }).format(names)

/** Materials named on a row; the rest are counted */
const NAMED_MATERIALS = 2

function madeFromText(tx: DocumentsText, names: readonly string[]): string {
  const more = names.length - NAMED_MATERIALS
  const named = names.slice(0, NAMED_MATERIALS).join(', ')
  return more > 0
    ? tx('madeFromMore', { names: named, count: more })
    : tx('madeFrom', { names: named })
}
