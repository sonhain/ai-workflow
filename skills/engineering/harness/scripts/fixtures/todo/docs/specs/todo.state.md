# State: todo

## Done

- Initializer wrote `docs/specs/todo.features.json` with F1, F2, and F3. All start with `"passes": false`.

## Left

- Implement F1: add a todo.

## Decisions

- The harness is the only writer of `passes`.

## Next command

```bash
TASK=todo bash <skill-dir>/scripts/harness.sh todo
```
