// Player-facing column numbers, independent of the hint search. The first
// two levels have sample routes. Each four-queue level lists every solution,
// counting a linked pair once regardless of the end tapped.
export const routes = [
  ['123122313132'],
  ['122313323211', '322311323121'],
  ['13331142211242443342', '31331142211242443342', '33131142211242443342'],
  ['33323344122221111444'],
  ['3211244124132331'],
]
export const challenges = Array.from(routes.entries()).slice(2)
export const alternateLinks = '3312244124432341'
