# Third party code

## Hairline

Parts of the line figure geometry in `src/figures/geometry.ts` (the rounded rings, the hull of an
extruded ring, the prism rims and the filleted path) are adapted from Hairline by Lucas Marques,
https://github.com/lucasmarkes/hairline. None of Hairline's own figures are included.

MIT License

Copyright (c) 2026 Lucas Marques

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Depth Anything V2 Small

The Inside footage style reads depth with Depth Anything V2 Small, https://github.com/DepthAnything/Depth-Anything-V2,
as converted at https://huggingface.co/onnx-community/depth-anything-v2-small. The browser downloads it when it is
first needed; it is not included here. Apache License 2.0.

## HuBERT large, fine-tuned on LibriSpeech

The times of sung words are read off the letters that HuBERT large hears (hubert-large-ls960-ft by Facebook AI,
https://huggingface.co/facebook/hubert-large-ls960-ft), as converted at
https://huggingface.co/Xenova/hubert-large-ls960-ft (`onnx/model_q4f16.onnx`, 197 MB). The browser downloads it when it
is first needed; it is not included here. The original is under the Apache License 2.0; the converted copy states no
license of its own.
