"""TEST ONLY: an offline agent for the Workshop's real-window tests, run by the
real Code Puppy engine (`--agent scripted_agent:agent`, test copies only; see
src/main/engine/profile.js). No network, no login. It answers by keyword:

  "markdown"    thinks, then replies with headings, lists, a table, links and code blocks
  "think"       thinks twice (two notes), then a short reply
  "rate limit"  fails the way a provider's usage limit does (HTTP 429 with a reset time)
  pictures      says how many pictures reached it
  "@" lines     says which dropped files reached it
  otherwise     thinks once and says woof
"""

import asyncio

from pydantic_ai import Agent
from pydantic_ai.exceptions import ModelHTTPError
from pydantic_ai.messages import BinaryContent, ImageUrl, ModelRequest, ModelResponse, TextPart, ThinkingPart, UserPromptPart
from pydantic_ai.models.function import AgentInfo, DeltaThinkingPart, FunctionModel

MARKDOWN = """# Cookie report

Here is **bold**, *italic* and `inline code`.

- first point
- second point

1. one
2. two

| Flavour | Stars |
| --- | --- |
| Peanut | 5 |

[Code Puppy](https://example.com)

```python
def woof():
    return "woof"
```

```js
const tail = 'wag'
```
"""


def last_prompt(messages):
    """Every user part of the newest request (the engine may add its own beside the typed one)."""
    for message in reversed(messages):
        if isinstance(message, ModelRequest):
            parts = [part.content for part in message.parts if isinstance(part, UserPromptPart)]
            if parts:
                return [item for content in parts for item in ([content] if isinstance(content, str) else content)]
    return []


def plan(messages):
    """[(kind, text)] for this reply: kind is 'thought' or 'text'. Raises for the error case."""
    content = last_prompt(messages)
    words = "\n".join(p for p in content if isinstance(p, str))
    pictures = sum(isinstance(p, (BinaryContent, ImageUrl)) for p in content)
    lowered = words.lower()
    if "slowly" in lowered:
        return [("thought", "Taking my time."), ("slow", " ".join(f"word{n}" for n in range(40)))]
    if "which tools" in lowered:
        return [("text", "Tools: " + ", ".join(sorted(TOOLS_SEEN)))]
    if "rate limit" in lowered:
        raise ModelHTTPError(status_code=429, model_name="scripted", body={"error": "usage limit reached; resets at 2026-12-13T09:00:00Z"})
    if pictures:
        return [("thought", "Looking at the picture."), ("text", f"I got {pictures} picture(s).")]
    dropped = [line.strip() for line in words.splitlines() if line.strip().startswith("@")]
    if dropped:
        return [("thought", "Reading what was dropped."), ("text", "Dropped: " + ", ".join(dropped))]
    if "markdown" in lowered:
        return [("thought", "Formatting a report."), ("text", MARKDOWN)]
    if "think" in lowered:
        return [("thought", "First thought: sniff."), ("thought", "Second thought: wag."), ("text", "Done thinking.")]
    return [("thought", "A quick sniff."), ("text", "Woof!")]


TOOLS_SEEN: set[str] = set()


def respond(messages, info: AgentInfo) -> ModelResponse:
    TOOLS_SEEN.update(tool.name for tool in info.function_tools)
    return ModelResponse(parts=[ThinkingPart(text) if kind == "thought" else TextPart(text) for kind, text in plan(messages)])


# "slow" replies stream word by word (about 10 seconds), so there is time to steer or stop them.


async def stream(messages, info: AgentInfo):
    TOOLS_SEEN.update(tool.name for tool in info.function_tools)
    for index, (kind, text) in enumerate(plan(messages)):
        if kind == "thought":
            yield {index: DeltaThinkingPart(content=text)}
        elif kind == "slow":
            for word in text.split(" "):
                await asyncio.sleep(0.25)
                yield word + " "
        else:
            yield text


agent = Agent(FunctionModel(respond, stream_function=stream, model_name="scripted"), name="scripted")
