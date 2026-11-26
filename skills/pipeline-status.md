# Skill: pipeline status report

Use when: I ask what's on my plate, what's due, or where things stand.

1. Read `workspace/pipeline.csv`.
2. Group active videos by status (skip `published` and `cancelled` unless I ask).
3. Flag:
   - anything with a due date in the next 7 days or overdue
   - rows with `disclosure_in_hook` not `yes` at `script-review` or later
   - videos whose folder still has `[VERIFY: ...]` at `brand-review` or `ready`
4. Report in a short table. Change nothing unless I ask, and never set `published`.
