# Which field should I use?

Suppose you have a photo of the finish board and a note from the race director.
Keep the printed result, your reading of it and later decisions distinct.

| What you have | Where it goes | Example |
|---|---|---|
| A [printed result](orr.md#classifications) | The finish order in `classifications`, with one row in `entries` per finisher | The board gives Finch second. The row reads `{"participant":"p2","position":2}`. |
| An [odd original value](orr.md#keeping-the-source-as-published) | `as_published` beside the value you recorded | The time reads `1:03,5`. Keep `"total_time":63.5` and `"as_published":{"total_time":"1:03,5"}`. |
| A [source](orr.md#source-citations) | The race's `event.sources` | Cite the photo with `{"file":"board.jpg","note":"Final board after race 2"}`. |
| A fact you [worked out](orr.md#worked-out-not-stated) while making the record | `inferred` beside the fact, with the reason | The complete qualifying order puts Finch 17th. Record `"status":"dnq"` and `"inferred":{"status":"17th in qualifying, top 16 advanced"}`. Absence from the final alone proves nothing. |
| Your [interpretation](orr.md#interpretation-files) of someone else's evidence | A separate interpretation file | Only heat sheets survive. Give your reconstructed finish order in `orders`, explain your method and name yourself in `by`. Keep the sheets unchanged. |
| An official [ruling](orr.md#rulings) | `rulings` in the race or season | The director voided heat 2 because the timer failed. Identify the heat in `scope`, the director in `by`, and give the `decision` and `reason`. |
| A [correction](changes.md) | A Changes document | You typed third where the board says second. Record the change from 3 to 2 and cite the photo. The organizer's decision hasn't changed. |
| A [history](changes.md) | A History document | Keep the starting record and the accepted corrections in order so someone can replay what changed and when. |
