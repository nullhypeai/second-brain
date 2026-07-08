import { after } from "next/server";
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { CHAT_MODEL } from "@/lib/ai/models";
import { brainInstructions, buildBrainContext, fileAnswerBack } from "@/lib/brain";

export const maxDuration = 60;

export async function POST(req: Request) {
  const { messages }: { messages: UIMessage[] } = await req.json();

  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const query =
    lastUser?.parts
      .filter((part) => part.type === "text")
      .map((part) => part.text)
      .join("\n") ?? "";

  const context = await buildBrainContext(query);

  const result = streamText({
    model: CHAT_MODEL,
    instructions: brainInstructions(context),
    messages: await convertToModelMessages(messages),
  });

  after(async () => {
    const answer = await result.text;
    await fileAnswerBack(query, answer);
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
