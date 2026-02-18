# PocketAgents End-to-End Testing Guide

Use this guide to systematically test the entire application. Please note any bugs, UI glitches, or missing features in the [Feedback Log](#feedback-log) at the bottom.

## 1. Setup

Ensure you have a fresh environment or know your current state.

```bash
# Run in dev mode (easiest for testing features)
bun run dev

# OR download a release binary first:
# https://github.com/treyorr/pocket-agents/releases/latest
#
# OR Run in production mode (for testing auth)
# ./pocket-agents serve --admin-key "test1234"
#
# OR rely on the generated admin key (printed to stdout on first run)
```

## 2. Testing Scenarios

### A. Settings & Configuration (First Run)
*Goal: Ensure the system can be configured.*

1.  **Navigate to Settings**.
2.  **Provider Keys**:
    *   [ ] Add a new provider key (e.g., `OPENAI_API_KEY`).
    *   [ ] Verify the value is masked (`**********`).
    *   [ ] Try to copy the ID.
3.  **Models**:
    *   [ ] Add a new model (e.g., `gpt-4o`).
    *   [ ] Select Provider: `openai`.
    *   [ ] Link the provider key you just created.
    *   [ ] Save and verify it appears in the list.
    *   [ ] Create a new Client Key (Scope: "Client").
    *   [ ] Copy the raw key shown (it should verify it won't be shown again).
    *   [ ] Create a NEW Admin Key.
    *   [ ] Verify you can use this key to log in (logout first).
    *   [ ] Try to delete the LAST admin key (should see error).

### B. Tools (The Building Blocks)
*Goal: Ensure tools can be created, edited, and executed.*

1.  **Navigate to Tools**.
2.  **Internal Tools**:
    *   [ ] Verify `search_memory`, `list_tools`, etc. exist with "System" badges.
    *   [ ] Verify they have a Lock icon (cannot delete).
    *   [ ] Click "Edit" tab: Verify fields are read-only for internal tools.
3.  **Create HTTP Tool**:
    *   [ ] Click "New Tool".
    *   [ ] Name: `weather`.
    *   [ ] URL: `https://wttr.in/{{location}}?format=3`.
    *   [ ] Method: `GET`.
    *   [ ] Params Schema (use the JSON Editor):
        ```json
        {
          "type": "object",
          "properties": {
            "location": { "type": "string" }
          }
        }
        ```
    *   [ ] Save.
4.  **Test Tool**:
    *   [ ] Go to "Tester" tab (or column).
    *   [ ] Enter JSON params: `{ "location": "London" }`.
    *   [ ] Click "Run Test".
    *   [ ] Verify output appears and is correct.

### C. Knowledge (RAG)
*Goal: Ensure documents can be uploaded and searched.*

1.  **Navigate to Knowledge**.
2.  **Create Collection**:
    *   [ ] Click "New Collection".
    *   [ ] Name: `product-docs`.
    *   [ ] Embedding Model: Select the model you configured (or default).
3.  **Upload**:
    *   [ ] Click into the collection.
    *   [ ] Upload a text file or markdown file.
    *   [ ] Verify status goes from `pending` -> `processed`.
4.  **Test Search**:
    *   [ ] Go to "Search" tab.
    *   [ ] Query: A phrase from your document.
    *   [ ] Verify the correct chunk is returned with a high similarity score.

### D. Agents (The Core)
*Goal: Ensure agents can chat, use tools, and use memory.*

1.  **Create Agent**:
    *   [ ] Click "New Agent".
    *   [ ] Name: `Reviewer`.
    *   [ ] Model: Select your configured model.
    *   [ ] System Prompt: "You are a helpful assistant."
2.  **Configure Agent**:
    *   [ ] Go to "Tools" tab. Attach the `weather` tool and `search_memory` tool.
    *   [ ] Go to "Overview" tab. Link the `product-docs` Knowledge Collection.
3.  **Chat (Streaming)**:
    *   [ ] Go to "Chat" tab.
    *   [ ] Message 1: "Hello" (Verify fast streaming response).
    *   [ ] Message 2: "Check the weather in Paris." (Verify **Tool Call** card appears, spins, then shows result, then LLM answers).
    *   [ ] Message 3: Ask a question about your uploaded document. (Verify "Using Knowledge" or RAG injection works).

### E. Monitoring
*Goal: Verify observability.*

1.  **Navigate to Monitoring**.
2.  **Check Runs**:
    *   [ ] You should see the runs from your Chat testing above.
    *   [ ] Verify status (Completed/Failed).
    *   [ ] Click a run to see details.
3.  **Timeline**:
    *   [ ] Verify `TEXT_MESSAGE`, `TOOL_CALL`, etc. events in the timeline.

---

## 3. Feedback Log

Copy this section to your notes to record issues.

| Area (Agent/Tool/etc) | Issue / Bug / Tweaks | Priority |
|-----------------------|----------------------|----------|
|                       |                      |          |
|                       |                      |          |
|                       |                      |          |

**Example:**
*   *Tools: JSON Editor cursor jumps to end on every keystroke.*
*   *Agents: "New Agent" modal doesn't clear after close.*
*   *UI: Sidebar is too wide on small screens.*
