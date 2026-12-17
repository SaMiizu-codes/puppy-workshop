// Which Code Puppy versions this Workshop build was checked with, and what to
// do with the one that's installed. Never promises more than was checked:
//
//   verified     checked with exactly this Code Puppy and pax: the full Workshop
//   unverified   newer than checked, and the engine still looks the same: the
//                full Workshop with a "not checked yet" badge; features whose
//                probe fails are hidden (capabilities.js)
//   unsupported  older than the minimum, or the engine doesn't look like the
//                protocol this build speaks: no Workshop chat; offer the
//                engine's own page and an update/rollback
//   missing      Code Puppy isn't installed
import { compareVersions, isVersion } from './versions.js'

export const CompatStatus = Object.freeze({
  VERIFIED: 'verified',
  UNVERIFIED: 'unverified',
  UNSUPPORTED: 'unsupported',
  MISSING: 'missing',
})

/** Kept by hand: add a row only after the M0 probe (test/engine/m0-probe.mjs) passes against that version. */
export const MANIFEST = Object.freeze({
  minimum: '1.0.6',
  adapter: 'web-v2',
  verified: Object.freeze([Object.freeze({ codePuppy: '1.0.6', pax: '0.81.0', checkedAt: '2026-12-12' })]),
})

/** Is this exact pair in the manifest? */
export const isVerified = ({ codePuppy, pax }, manifest = MANIFEST) =>
  manifest.verified.some((row) => row.codePuppy === codePuppy && (!pax || row.pax === pax))

/**
 * Decide from what's installed (`{ codePuppy, pax }`) and, once the engine
 * runs, whether it looked like the protocol we speak (`shapeOk`; undefined
 * before it has started). Returns { status, reason }.
 */
export function judge({ codePuppy, pax, shapeOk } = {}, manifest = MANIFEST) {
  if (!codePuppy) return { status: CompatStatus.MISSING, reason: 'Code Puppy isn\u2019t installed.' }
  if (!isVersion(codePuppy) || compareVersions(codePuppy, manifest.minimum) < 0) {
    return {
      status: CompatStatus.UNSUPPORTED,
      reason: `Code Puppy ${codePuppy} is older than ${manifest.minimum}, the first version this Workshop works with.`,
    }
  }
  if (shapeOk === false) {
    return {
      status: CompatStatus.UNSUPPORTED,
      reason: `Code Puppy ${codePuppy} talks in a way this Workshop doesn\u2019t understand yet.`,
    }
  }
  if (isVerified({ codePuppy, pax }, manifest)) return { status: CompatStatus.VERIFIED, reason: '' }
  return {
    status: CompatStatus.UNVERIFIED,
    reason: `Code Puppy ${codePuppy} hasn\u2019t been checked with this Workshop yet. Everything that still answers the way it should keeps working.`,
  }
}

/** For the update manager: may this version be installed from the Workshop without a warning? Unverified ones always need the user's explicit yes. */
export function updateAdvice(targetVersion, manifest = MANIFEST) {
  if (!isVersion(targetVersion)) return { verified: false, allowed: false, reason: 'That isn\u2019t a version number.' }
  if (compareVersions(targetVersion, manifest.minimum) < 0) {
    return { verified: false, allowed: false, reason: `This Workshop needs Code Puppy ${manifest.minimum} or newer.` }
  }
  const verified = manifest.verified.some((row) => row.codePuppy === targetVersion)
  return verified
    ? { verified: true, allowed: true, reason: '' }
    : { verified: false, allowed: true, reason: 'Not checked with this Workshop yet: it will only be installed if you confirm.' }
}
