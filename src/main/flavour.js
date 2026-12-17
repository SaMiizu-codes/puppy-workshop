// Which Workshop this build is: the public Puppy Workshop. Nothing else in the
// code names a person or a product, so a fork only changes this file (and
// electron-builder.yml) to become its own Workshop with its own identity and
// data folder.
export const FLAVOUR = Object.freeze({
  id: 'public',
  productName: 'Puppy Workshop',
  appId: 'io.github.samiizu-codes.puppy-workshop',
  // Every first run is a new one: the welcome lets people name their Workshop and puppy.
  existingInstallProfile: null,
  // There are no chats from an older Workshop to show.
  oldWorkshop: null,
})
