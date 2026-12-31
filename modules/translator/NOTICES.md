# Translation engine and models

- Engine: [mozilla/translations](https://github.com/mozilla/translations),
  `inference/`, built from the pinned submodule in `vendor/translations`.
  bergamot-translator is MPL-2.0. It includes Marian (MIT), and its own
  submodules and `3rd_party` directories carry their licences.
- PCRE2 (BSD): the engine's build downloads its source from the PCRE2 project.
- Models: Mozilla's Firefox Translations models (MPL-2.0). They are not part of
  the app; the user downloads the ones they ask for.
