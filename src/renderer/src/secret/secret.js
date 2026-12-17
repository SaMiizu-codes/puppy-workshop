// The secure entry page: one field, in a window of its own. What is typed goes to the main process through
// the bridge (preload/secret.js) and nowhere else: not stored, not logged, not put in the address bar.
import '../styles.css'
import '../theme-dark.css'
import './secret.css'

const $ = (id) => document.getElementById(id)
const input = $('secret-input')
const problem = $('secret-problem')

async function start() {
  const about = await window.secretEntry.describe()
  $('secret-title').textContent = about?.title || 'Enter your key'
  $('secret-label').textContent = about?.label || 'Key'
  input.focus()
}

async function save() {
  const value = input.value
  if (!value.trim()) {
    problem.textContent = 'Type or paste it first.'
    problem.hidden = false
    return
  }
  input.value = '' // gone from the page the moment it is sent
  const sent = await window.secretEntry.submit(value)
  if (!sent) {
    problem.textContent = 'That didn’t go through. Close this window and try again.'
    problem.hidden = false
  }
}

$('secret-save').addEventListener('click', save)
$('secret-cancel').addEventListener('click', () => window.secretEntry.cancel())
$('secret-show').addEventListener('change', (event) => {
  input.type = event.target.checked ? 'text' : 'password'
})
input.addEventListener('input', () => {
  problem.hidden = true
})
window.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') save()
  if (event.key === 'Escape') window.secretEntry.cancel()
})
start()
