// Changing files inside one project (src/main/files/project-disk.js): atomic
// writes, nothing replaced by accident, never through links, deletes to the bin.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, symlinkSync } from 'node:fs'
import path from 'node:path'
import { diskTrouble, DiskError, ProjectDisk } from '../../src/main/files/project-disk.js'
import { APP_TEXT, disposableProject, OUTSIDE_CANARY } from '../helpers/disposable-project.js'

async function withDisk(run) {
  const place = disposableProject()
  const trashed = []
  try {
    const disk = await ProjectDisk.open(place.project, { trash: async (full) => trashed.push(full) })
    await run(place, disk, trashed)
  } finally {
    place.cleanup()
  }
}

test('writes replace the whole file in one go, create folders as needed, and leave no temp files', async () => {
  await withDisk(async (place, disk) => {
    await disk.write('src/App.jsx', 'new\r\n')
    assert.equal(readFileSync(place.at('src/App.jsx'), 'utf8'), 'new\r\n')
    await disk.write('docs/new/notes.md', Buffer.from([0xef, 0xbb, 0xbf, 0x68, 0x69]))
    assert.deepEqual([...readFileSync(place.at('docs/new/notes.md'))], [0xef, 0xbb, 0xbf, 0x68, 0x69], 'bytes as given')
    assert.deepEqual(readdirSync(place.at('src')).filter((name) => name.endsWith('.tmp')), [])
    await assert.rejects(disk.write('src', 'x'), /not a plain file/)
  })
})

test('new files and folders never replace anything', async () => {
  await withDisk(async (place, disk) => {
    await disk.createFile('src/empty.js')
    await disk.createFolder('src/components')
    assert.equal(readFileSync(place.at('src/empty.js'), 'utf8'), '')
    await assert.rejects(disk.createFile('src/App.jsx'), /already there/)
    await assert.rejects(disk.createFolder('src'), /already there/)
    assert.equal(readFileSync(place.at('src/App.jsx'), 'utf8'), APP_TEXT)
    await assert.rejects(disk.createFile('missing/x.js'), /isn\u2019t there/)
  })
})

test('moves and renames stay inside the project and never land on something', async () => {
  await withDisk(async (place, disk) => {
    await disk.move('src/App.jsx', 'src/Main.jsx')
    assert.equal(readFileSync(place.at('src/Main.jsx'), 'utf8'), APP_TEXT)
    await disk.move('src/Main.jsx', 'src/main.jsx')
    assert.deepEqual(readdirSync(place.at('src')), ['main.jsx'], 'a change of capitals only renames in place')
    await assert.rejects(disk.move('src/main.jsx', 'README.md'), /already there/)
    await assert.rejects(disk.move('src', 'src/inner'), /inside itself/)
    await assert.rejects(disk.move('src/main.jsx', '../escape.jsx'), DiskError)
    await assert.rejects(disk.move('src/gone.jsx', 'x.jsx'), /isn\u2019t there/)
  })
})

test('deleting goes to the Recycle Bin, and only works when there is one', async () => {
  await withDisk(async (place, disk, trashed) => {
    await disk.moveToTrash('src/App.jsx')
    // The bin gets the REAL full path (the project's temp folder may be spelled with a short name here).
    assert.equal(trashed.length, 1)
    assert.ok(trashed[0].endsWith(`${path.sep}${path.basename(place.project)}${path.sep}src${path.sep}App.jsx`), trashed[0])
    const noBin = await ProjectDisk.open(place.project)
    await assert.rejects(noBin.moveToTrash('README.md'), /Recycle Bin isn\u2019t available/)
    assert.ok(existsSync(place.at('README.md')))
  })
})

test('links, junctions and other spellings are never walked through', async () => {
  await withDisk(async (place, disk) => {
    symlinkSync(place.outside, place.at('linked'), 'junction')
    await assert.rejects(disk.write('linked/hidden.txt', 'x'), /is a link/)
    await assert.rejects(disk.moveToTrash('linked'), /is a link/)
    await assert.rejects(disk.write('SRC/App.jsx', 'x'), /exact name/)
    assert.equal(readFileSync(path.join(place.outside, 'hidden.txt'), 'utf8'), OUTSIDE_CANARY)
  })
})

test('stat notices changes; trouble is explained without paths', async () => {
  await withDisk(async (place, disk) => {
    const before = await disk.stat('src/App.jsx')
    assert.equal(before.size, Buffer.byteLength(APP_TEXT))
    await disk.write('src/App.jsx', 'longer text than before\n')
    assert.notDeepEqual(await disk.stat('src/App.jsx'), before)
    assert.equal(await disk.stat('src/gone.js'), null)
    assert.equal(await disk.stat('src'), null, 'folders have no stat here')
    assert.equal(diskTrouble({ code: 'EEXIST' }), 'Something with that name is already there.')
    assert.equal(diskTrouble({ code: 'EBUSY', message: 'C:\\Users\\x' }).includes('C:'), false)
    assert.equal(diskTrouble(null), 'That didn\u2019t work (unknown problem).')
  })
})
