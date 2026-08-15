# Grilling: integration plan

Status: open
Type: grilling
Blocked by: (none)

## Question

How does the proven GPU renderer (tickets 02–04: worker-owned device, draft→commit scheduling, worker export) plug into the real app? Pin: the Stage-contract changes (Background/Post become GPU passes fed by the worker — what happens to their Canvas2D implementations and the Intermediates/cache contract), where the worker lives in the module structure, how config edits travel (main→worker messages vs config-in-worker), warmup timing (shader precompile at app idle), and the draft/commit policy per editor interaction. Ends in execution tickets.
