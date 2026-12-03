import { describe, expect, it } from "vitest";
import { defaultNotificationState, emitNotification } from "./notifications";

describe("notifications", () => {
  const at = { year: 2026, month: 8, day: 2, hour: 9 };

  it("dedupes same day with cooldown", () => {
    const state = defaultNotificationState();
    const first = emitNotification(state, {
      id: "a1",
      tier: "letter",
      kind: "drought_watch",
      title: "Late rains",
      body: "Dry start",
      priority: 1,
      at,
      cooldownDays: 3,
      dedupeKey: "drought_watch",
    });
    const second = emitNotification(state, {
      id: "a2",
      tier: "letter",
      kind: "drought_watch",
      title: "Late rains",
      body: "Still dry",
      priority: 1,
      at,
      cooldownDays: 3,
      dedupeKey: "drought_watch",
    });
    expect(first).not.toBeNull();
    expect(second).toBeNull();
    expect(state.log.length).toBe(1);
  });

  it("keeps one letter per title when the same note comes back on a later day", () => {
    const state = defaultNotificationState();
    const send = (day: number, id: string): void => {
      emitNotification(state, {
        id,
        tier: "letter",
        kind: "season",
        title: "Morning choice",
        body: `Morning ${day}`,
        priority: 1,
        at: { ...at, day },
        cooldownDays: 1,
        dedupeKey: "morning_choice",
      });
    };
    send(2, "morning-2");
    send(3, "morning-3");
    expect(state.letters).toHaveLength(1);
    expect(state.letters[0]?.body).toBe("Morning 3");
    expect(state.letters[0]?.title).toBe("Morning choice");
  });
});
