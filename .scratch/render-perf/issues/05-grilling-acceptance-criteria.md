# Grilling: acceptance criteria

Status: open
Type: grilling
Blocked by: (none)

## Question

Pin the acceptance bar the final pipeline must clear: responsiveness budgets (never-freeze floor, drag-latency, commit→preview), the side-by-side protocol for judging preview ≡ export ("almost identical" made concrete), and export-time ceiling.

## Comments

- From ticket 02: automated side-by-side comparison must run headed Chrome — headless `drawImage` from a webgpu canvas returns transparent black (`toDataURL` works). Factor into the referee protocol.
