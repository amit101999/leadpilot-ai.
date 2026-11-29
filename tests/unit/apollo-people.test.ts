import { describe, expect, it } from "vitest";
import { parsePeopleReveal, parsePeopleSearch } from "@/modules/apollo/people";

describe("parsePeopleSearch", () => {
  it("reads masked candidates and availability flags", () => {
    const { people, totalEntries } = parsePeopleSearch({
      total_entries: 7,
      people: [
        {
          id: "p1",
          first_name: "Asha",
          last_name_obfuscated: "R***o",
          title: "CEO",
          has_email: true,
          has_direct_phone: "Yes",
        },
        {
          id: "p2",
          first_name: "Vik",
          title: null,
          has_email: false,
          has_direct_phone: "Maybe: please request",
        },
        { first_name: "No id" },
      ],
    });
    expect(totalEntries).toBe(7);
    expect(people).toHaveLength(2);
    expect(people[0]).toMatchObject({
      apolloPersonId: "p1",
      lastNameObfuscated: "R***o",
      hasEmail: true,
      hasDirectPhone: true,
    });
    expect(people[1]).toMatchObject({ hasEmail: false, hasDirectPhone: false });
  });

  it("tolerates an unexpected body", () => {
    expect(parsePeopleSearch(null)).toEqual({ people: [], totalEntries: 0 });
  });
});

describe("parsePeopleReveal", () => {
  it("reads revealed people and the exact credit charge", () => {
    const { people, creditsConsumed } = parsePeopleReveal({
      credits_consumed: 1,
      matches: [
        {
          id: "p1",
          first_name: "Asha",
          last_name: "Rao",
          title: "CEO",
          email: "asha@zp.example",
          email_status: "verified",
          linkedin_url: "http://www.linkedin.com/in/asha",
          organization: { id: "org1" },
        },
        null,
      ],
    });
    expect(creditsConsumed).toBe(1);
    expect(people).toHaveLength(1);
    expect(people[0]).toMatchObject({ lastName: "Rao", email: "asha@zp.example", emailStatus: "verified" });
  });

  it("never treats Apollo's locked placeholder as an email", () => {
    const { people } = parsePeopleReveal({
      matches: [
        { id: "p1", email: "email_not_unlocked@domain.com" },
        { id: "p2", email: "not an email" },
      ],
    });
    expect(people.map((p) => p.email)).toEqual([null, null]);
  });
});
