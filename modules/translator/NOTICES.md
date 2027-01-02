# Translation engine and models

The engine is [mozilla/translations](https://github.com/mozilla/translations),
`inference/`, built from the pinned submodule in `vendor/translations`. The
build also downloads PCRE2 10.50. All the components below are linked into
`libzest_translator.so`. Their license texts are in
[THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md#translation-engine-components).

| Component | License | Copyright, as the source states it |
| --- | --- | --- |
| bergamot-translator | MPL-2.0 | no copyright line in its license |
| Marian | MIT | 2016 Marcin Junczys-Dowmunt, the University of Edinburgh, Adam Mickiewicz University |
| Intel contributions to Marian | MIT | 2017-2018 Intel Corporation |
| ssplit-cpp | Apache-2.0 | 2019 University of Edinburgh |
| PCRE2 | BSD-3-Clause with PCRE2 exception | 1997-2007 University of Cambridge; 2007-2024 Philip Hazel; 2010-2024 Zoltan Herczeg |
| sljit, in PCRE2 | BSD-2-Clause | Zoltan Herczeg |
| SentencePiece | Apache-2.0 | 2016 Google Inc. |
| Abseil parts | Apache-2.0 | 2017 The Abseil Authors |
| protobuf-lite | BSD-3-Clause | 2008 Google Inc. |
| Darts-clone | BSD | 2008-2011 Susumu Yata |
| esaxx | MIT | 2010 Daisuke Okanohara |
| ruy | Apache-2.0 | 2019 Google LLC |
| cpuinfo | BSD-2-Clause | 2019 Google LLC; 2017-2018 Facebook Inc.; 2012-2017 Georgia Institute of Technology; 2010-2012 Marat Dukhan |
| clog | BSD-2-Clause | 2018 Marat Dukhan; 2017-2018 Facebook Inc.; 2017 Georgia Institute of Technology |
| CLI11 | BSD-3-Clause | 2017-2018 University of Cincinnati |
| Faiss | MIT | Facebook, Inc. and its affiliates |
| mio | MIT | 2018 https://github.com/mandreyel/ |
| Pathie | BSD-2-Clause | 2015, 2017 Marvin Gülker |
| phf | MIT | 2014-2015 William Ahern |
| spdlog | MIT | 2016 Gabi Melman |
| fmt, inside spdlog | BSD | 2012-2015 Victor Zverovich |
| yaml-cpp | MIT | 2008-2015 Jesse Beder |
| zstr | MIT | 2015 Matei David, Ontario Institute for Cancer Research |
| cnpy | MIT | 2011 Carl Rogers |
| simd_utils | BSD-2-Clause | 2019 JishinMaster |
| sse2neon | MIT | the contributors listed in its header |
| neon_mathfun | zlib | 2011 Julien Pommier |
| zlib | zlib | 1995-2017 Jean-loup Gailly and Mark Adler |
| ThreadPool | zlib | 2012 Jakob Progsch, Václav Zeman |
| half_float (umHalf) | BSD-3-Clause | 2006-2008 Chris Maiwald, Alexander Gessler |
| CNTK exception helper | MIT | Microsoft |
| ONNX protocol definitions | MIT | Facebook Inc. and Microsoft Corporation |
| HTML scanner | BSD | Andrew Fedoniouk |

The `nonbreaking_prefixes` files of ssplit-cpp (LGPL-2.1) are not in the APK.

Models: Mozilla's Firefox Translations models (MPL-2.0). They are not part of
the app; the user downloads the ones they ask for.
