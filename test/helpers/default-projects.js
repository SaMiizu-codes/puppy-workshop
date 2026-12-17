// Alex's original two projects, the shelf of a copy that has never saved one.
// Tests only: the app itself starts with an empty shelf (a new install has no personal projects).
export const DEFAULT_PROJECTS = Object.freeze([
  Object.freeze({
    id: 'bakery',
    name: 'Bakery',
    tagline: 'A cozy kitchen',
    path: 'C:\\Users\\Example\\Documents\\Bakery',
    color: 'peach',
    icon: 'chef',
  }),
  Object.freeze({
    id: 'garden',
    name: 'Garden',
    tagline: 'Greenhouse notes',
    path: 'C:\\Projects\\garden',
    color: 'mint',
    icon: 'bloom',
  }),
])

