# Proctor â€” Online examination event analyser

A browser based demonstration app for reviewing timestamped events from an online examination. It analyses recorded or simulated events; it does not perform live webcam, browser, face, or phone detection.

## Run it

Open `index.html` in a modern browser. The app has no build step or package installation. It starts with the example examination from the project overview. Added and imported events are saved in that browser's local storage.

## Publish with GitHub Pages

The workflow in `.github/workflows/pages.yml` publishes the static app whenever changes are pushed to `main` and supports manual runs from GitHub Actions.

1. Push this project to a GitHub repository on the `main` branch.
2. In the repository, open **Settings â†’ Pages** and select **GitHub Actions** as the build and deployment source.
3. Run the **Deploy to GitHub Pages** workflow (or push a commit to `main`).
4. Open the URL shown in the workflow's deployment summary. GitHub Pages may take a short time to publish the first deployment.

## Use it

- **Add event:** enter an event type, local timestamp, and optional reviewer note.
- **Import CSV:** import a header row with `timestamp,event_type,notes`. `time` and `type` are accepted as aliases; notes are optional. Dates should be parseable by the browser (for example `2025-10-18T10:05:00`).
- **Review:** use the event type filter, timeline, frequency analysis, repeated pattern panel, and priority queue.
- **Export report:** download a CSV report containing the session summary, event counts, patterns, chronological events, and review priorities.

## DAA concepts in the implementation

- **Merge sort â€” `mergeSort`:** recursively sorts events by timestamp in O(n log n) time and O(n) additional space.
- **Hash map â€” `frequencies`:** counts each event type in one pass, O(n) average time and O(k) space for k event types.
- **Sliding window â€” `detectPatterns`:** groups sorted events by type, then advances left and right bounds to detect at least three occurrences inside five minutes. The overall work is O(n) after sorting, with O(n) grouping space.
- **Max heap â€” `MaxHeap` and `priorityQueue`:** keeps the highest weighted incidents at the root; inserting and removing take O(log m), peeking O(1), for m queued incidents. The current view drains the heap in priority order.

Severity weights and the risk indicator are review aids configured in `app.js`. A higher score is not proof of misconduct. Reviewers should check each event in its original context.

