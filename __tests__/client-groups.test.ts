import { describe, expect, it } from "vitest";
import { groupScheduleClients, selectionBelongsToClient } from "../lib/schedule/client-groups";

const accounts = [{ id: "school", username: "schoolhub_africa" }, { id: "trivo", username: "trivogames" }];

describe("Schedule client groups", () => {
  it("names a client by its business name, not an X handle, and leaves ad accounts out", () => {
    const groups = groupScheduleClients([{ id: "nhea", username: "nigerianhealthcareawards" }], [
      { id: "x", platform: "x", clientName: "NHEAeventlive", name: "NHEAeventlive", instagramAccountId: "nhea" },
      { id: "li", platform: "linkedin", clientName: "Nigerian Healthcare Excellence Award", name: "NHEA", instagramAccountId: "nhea" },
      { id: "ads", platform: "meta_ads", clientName: "Meta ads", name: "Ads", instagramAccountId: null },
    ]);
    expect(groups.map((g) => g.label)).toEqual(["Nigerian Healthcare Excellence Award"]);
    expect(groups[0].channels.map((c) => c.id)).toEqual(["x", "li"]);
  });

  it("shows every connected SchoolHub channel under one client", () => {
    const groups = groupScheduleClients(accounts, [
      { id: "li", platform: "linkedin", clientName: "SchoolHub", name: "SchoolHub Page", instagramAccountId: null },
      { id: "pin", platform: "pinterest", clientName: "SchoolHub", name: "SchoolHub", instagramAccountId: null },
    ]);
    expect(groups).toHaveLength(2);
    expect(groups.find((group) => group.key === "school")).toMatchObject({ label: "SchoolHub", channels: [{ id: "li" }, { id: "pin" }] });
  });

  it("uses the explicit client link when handles do not resemble the business name", () => {
    const groups = groupScheduleClients(accounts, [
      { id: "yt", platform: "youtube", clientName: "Our School", name: "Our School", instagramAccountId: null },
    ], [{ clientName: "Our School", instagramAccountId: "school" }]);
    expect(groups.find((group) => group.key === "school")?.channels.map((channel) => channel.id)).toEqual(["yt"]);
  });

  it("matches a connected Page to a unique client display name", () => {
    const groups = groupScheduleClients([{ id: "school", username: "sh_africa", name: "SchoolHub" }], [
      { id: "li", platform: "linkedin", clientName: "SchoolHub Page", name: "SchoolHub Page", instagramAccountId: null },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].channels.map((channel) => channel.id)).toEqual(["li"]);
  });

  it("merges the awards client's long display name with its shorter Instagram handle", () => {
    const groups = groupScheduleClients([{ id: "nhea", username: "nigerianhealthcareawards" }], [
      { id: "li", platform: "linkedin", clientName: "Nigerian Healthcare Excellence Award", name: "NHEA", instagramAccountId: null },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].channels.map((channel) => channel.id)).toEqual(["li"]);
  });

  it("keeps multiple unrelated connection-only clients without assuming an Instagram account", () => {
    const groups = groupScheduleClients(accounts, [
      { id: "a", platform: "pinterest", clientName: "Thanko Kings", name: "Thanko", instagramAccountId: null },
      { id: "b", platform: "linkedin", clientName: "Another Brand", name: "Other", instagramAccountId: null },
    ]);
    expect(groups.filter((group) => !group.account).map((group) => group.label)).toEqual(["Thanko Kings", "Another Brand"]);
  });

  it("keeps ambiguous matches separate until a staff member assigns them", () => {
    const groups = groupScheduleClients([{ id: "a", username: "schoolhub_africa" }, { id: "b", username: "schoolhub_uk" }], [
      { id: "li", platform: "linkedin", clientName: "SchoolHub", name: "Page", instagramAccountId: null },
    ]);
    expect(groups.find((group) => group.key === "conn:schoolhub")?.channels.map((channel) => channel.id)).toEqual(["li"]);
  });

  it("does not assign a connection using a client-link name shared by two accounts", () => {
    const groups = groupScheduleClients(accounts, [
      { id: "li", platform: "linkedin", clientName: "Shared Brand", name: "Page", instagramAccountId: null },
    ], [
      { clientName: "Shared Brand", instagramAccountId: "school" },
      { clientName: "Shared Brand", instagramAccountId: "trivo" },
    ]);
    expect(groups.find((group) => group.key === "conn:sharedbrand")?.channels.map((channel) => channel.id)).toEqual(["li"]);
  });

  it("keeps unnamed connections separate for explicit assignment", () => {
    const groups = groupScheduleClients(accounts, [
      { id: "li", platform: "linkedin", clientName: "", name: "", instagramAccountId: null },
      { id: "pin", platform: "pinterest", clientName: "", name: "", instagramAccountId: null },
    ]);
    expect(groups.filter((group) => group.key.startsWith("conn:")).map((group) => group.key)).toEqual(["conn:li", "conn:pin"]);
  });

  it("accepts channels belonging to one selected client", () => {
    const groups = groupScheduleClients(accounts, [
      { id: "li", platform: "linkedin", clientName: "SchoolHub", name: "Page", instagramAccountId: "school" },
      { id: "pin", platform: "pinterest", clientName: "SchoolHub", name: "Board", instagramAccountId: "school" },
    ]);
    expect(selectionBelongsToClient(groups, "school", ["li", "pin"])).toBe(true);
    expect(selectionBelongsToClient(groups, null, ["li", "pin"])).toBe(true);
  });

  it("rejects a post that mixes two clients or claims another client's Instagram", () => {
    const groups = groupScheduleClients(accounts, [
      { id: "li", platform: "linkedin", clientName: "SchoolHub", name: "Page", instagramAccountId: "school" },
      { id: "pin", platform: "pinterest", clientName: "Trivo", name: "Board", instagramAccountId: "trivo" },
    ]);
    expect(selectionBelongsToClient(groups, "school", ["li", "pin"])).toBe(false);
    expect(selectionBelongsToClient(groups, "trivo", ["li"])).toBe(false);
    expect(selectionBelongsToClient(groups, null, ["li", "missing"])).toBe(false);
  });
});
