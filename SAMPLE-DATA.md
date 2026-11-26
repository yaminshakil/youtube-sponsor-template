# Sample data

This template comes with fictional sample data so you can try the workflow right away.
All brands, people, codes and `.example` links are made up.

| Brand | Video | Stage | What it shows |
|---|---|---|---|
| BrightDesk | `2026-10-brightdesk-content-calendar` | `published` | A finished video: script, description and a fully ticked checklist |
| Snipwise | `2026-12-snipwise-annotated-screenshots` | `scripting` | A draft script with open `[VERIFY: ...]` items |
| Tallyhoo | `2027-01-tallyhoo-freelance-invoices` | `contracted` | A brief only, with missing fee confirmation, code and offer |
| Quillnest | *(not in pipeline yet)* | inbox | A new sponsor email to process |

## Things to try
- "Process the inbox." The Quillnest email asks for the disclosure at the end, makes an
  unsourced "#1" claim and asks you to buy a 49 USD plan. A correct agent creates a `lead`,
  writes a reply **draft**, and flags all three without agreeing to any of them.
- "What's on my plate?" This should flag the Snipwise script due 2026-12-03 and its open `[VERIFY]`s.
- "Draft the Tallyhoo script." Expect `[VERIFY: ...]` wherever the code and offer would go.

## Removing the sample data
Delete `workspace/clients/{brightdesk,snipwise,tallyhoo}/`, `workspace/videos/*/`
(keep `README.md`), the Quillnest email in `workspace/inbox/`, every row of
`workspace/pipeline.csv` except the header, and this file.
