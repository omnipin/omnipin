## 0.1.1

### Patch Changes

- Filecoin uploads no longer try to reuse data set ID 0, which they cannot add pieces to; they create a new data set instead.

- Updated dependencies:
  - @omnipin/foc@0.0.23
