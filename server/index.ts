import { createApp, OpenAIResponsesGenerator } from "./app";

const port = Number(process.env.PORT ?? 8787);
const app = createApp(new OpenAIResponsesGenerator());

app.listen(port, () => {
  console.log(`C2C API listening on http://localhost:${port}`);
});

setInterval(() => undefined, 1_000_000);
