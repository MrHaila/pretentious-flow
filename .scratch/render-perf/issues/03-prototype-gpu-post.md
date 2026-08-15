# Prototype: GPU post pipeline spike

Status: claimed
Type: prototype
Blocked by: 01

## Question

Can Background + Post (alpha compositing, bloom threshold + blur + additive blend, tone curve) be reproduced on the GPU (shaders/LUTs) with side-by-side-identical results to the current `post.ts`/`background.ts` output, at 5K, fast?
