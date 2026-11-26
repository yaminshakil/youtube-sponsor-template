# Skill: draft a sponsored tutorial script

Use when: I ask for a script, outline or description for a video.

1. Find the row in `workspace/pipeline.csv` and the brand's `workspace/clients/<brand-slug>/brief.md`.
2. Create `workspace/videos/<video-id>/` if needed, and copy `templates/video-script.md` to `script.md`
   (plus `video-description.md` → `description.md` and `pre-publish-checklist.md` → `checklist.md`).
3. Write the hook first, and make sure it **says plainly that the video is sponsored by the brand**.
4. Use only talking points, offers and claims that appear in the brief or another source file.
   Anything missing becomes `[VERIFY: ...]`. Never fill in a code, price, link or stat yourself.
5. List every `[VERIFY: ...]` under **Open questions**.
6. You may move the pipeline status to `scripting` or `script-review`, and add a dated note.
7. Tell me what's done and what still needs verifying.
