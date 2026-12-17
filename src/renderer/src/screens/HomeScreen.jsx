import { useCallback, useEffect, useState } from 'react'
import AboutButton from '../components/AboutButton.jsx'
import { useProfile } from '../profile.js'
import ThemeToggle from '../components/ThemeToggle.jsx'
import { SettingsGear } from '../components/WorkshopSettings.jsx'
import { Bunting, Floor, WallStars } from '../components/Decorations.jsx'
import NewProjectDialog from '../components/NewProjectDialog.jsx'
import ProjectFolder from '../components/ProjectFolder.jsx'
import PuppyFace from '../components/PuppyFace.jsx'
import BlockNotice, { RepairNotice, VersionNotice } from '../components/BlockNotice.jsx'
import StatusPill from '../components/StatusPill.jsx'
import { statusInfo } from '../status.js'

const NOTICE_MS = 4000
const FOLDERS_PER_SHELF = 3
const GREETING = 'Which project are we sniffing around in today?'
const WELCOME_NEW = 'Hooray! Your new project is on the shelf. Woof!'
// Everything the puppy might say on this screen. The bubble is sized to fit the
// longest one up front, so changing lines never resizes it or moves the puppy.
const LINES = [GREETING, WELCOME_NEW]
const NEW_PROJECT = Object.freeze({ id: 'new-project', isNewButton: true })

function useProjects() {
  const [projects, setProjects] = useState(null)
  const reload = useCallback(() => window.workshop.listProjects().then(setProjects), [])
  useEffect(() => {
    reload()
  }, [reload])
  return [projects, reload]
}

/** A short-lived message for the puppy to say. `count` lets the bubble re-wiggle on repeats. */
function useNotice() {
  const [notice, setNotice] = useState({ text: '', count: 0 })
  useEffect(() => {
    if (!notice.text) return undefined
    const timer = setTimeout(() => setNotice((current) => ({ ...current, text: '' })), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice])
  const say = (text) => setNotice((current) => ({ text, count: current.count + 1 }))
  return [notice, say]
}

function intoShelves(items) {
  const shelves = []
  for (let i = 0; i < items.length; i += FOLDERS_PER_SHELF) shelves.push(items.slice(i, i + FOLDERS_PER_SHELF))
  return shelves
}

export default function HomeScreen({ connection, onOpen, onCheckAgain }) {
  const { ownerName, puppyName } = useProfile()
  const [projects, reloadProjects] = useProjects()
  const [notice, say] = useNotice()
  const [creating, setCreating] = useState(false)
  const [arrivedId, setArrivedId] = useState(null)

  const onProjectAdded = async (project) => {
    setCreating(false)
    await reloadProjects()
    setArrivedId(project.id)
    say(WELCOME_NEW)
  }

  useEffect(() => {
    if (arrivedId) document.querySelector('.folder--arrived')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [arrivedId, projects])

  const renderFolder = (item) =>
    item.isNewButton ? (
      <ProjectFolder
        key={item.id}
        name="New Project"
        tagline="Start or add a project"
        color="lavender"
        icon="new"
        dashed
        onOpen={() => setCreating(true)}
      />
    ) : (
      <ProjectFolder
        key={item.id}
        name={item.name}
        tagline={item.tagline}
        color={item.color}
        icon={item.icon}
        arrived={item.id === arrivedId}
        missing={!item.found}
        hint={item.path}
        onOpen={() => onOpen(item)}
      />
    )

  return (
    <div className="home">
      <WallStars />
      <Floor />

      <header className="home__topbar">
        <AboutButton />
        <Bunting />
        <StatusPill status={connection.status} />
        <SettingsGear label="Workshop settings" title="Workshop settings" gearTestId="workshop-settings-gear" testId="workshop-settings" />
        <ThemeToggle />
      </header>
      <BlockNotice connection={connection} onCheckAgain={onCheckAgain} />
      <VersionNotice connection={connection} />
      <RepairNotice connection={connection} />

      <div className="home__stage">
        <section className="home__hello">
          <PuppyFace mood={statusInfo(connection.status).mood} size={104} />
          <div className={`speech${notice.text ? ' speech--notice' : ''}`} key={notice.count}>
            <h1 className="speech__title" data-testid="welcome-title">{ownerName ? `Welcome back, ${ownerName}!` : 'Welcome back!'}</h1>
            <div className="speech__lines">
              {LINES.map((line) => (
                <p key={line} className="speech__text speech__text--sizer" aria-hidden="true">
                  {line}
                </p>
              ))}
              <p className="speech__text" role="status" data-testid="puppy-says">
                {notice.text || GREETING}
              </p>
            </div>
          </div>
        </section>

        <main className="shelves">
          {projects === null ? (
            <p className="shelf__loading">Fetching your folders...</p>
          ) : (
            intoShelves([...projects, NEW_PROJECT]).map((row) => (
              <div className="shelf" key={row[0].id} data-testid="shelf">
                <div className="shelf__plank" aria-hidden="true" />
                <div className="shelf__folders">{row.map(renderFolder)}</div>
              </div>
            ))
          )}
        </main>
      </div>

      <footer className="home__footer">{puppyName} works through Code Puppy, with its own permissions: it asks before changing files unless you’ve told it otherwise.</footer>

      {creating && <NewProjectDialog onClose={() => setCreating(false)} onAdded={onProjectAdded} />}
    </div>
  )
}
