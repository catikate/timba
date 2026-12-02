// Harness check only: game rules live in docs/games/*.feature from phase 3 on.
import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import { expect } from "vitest";

const feature = await loadFeature("tests/gherkin/harness.feature");

describeFeature(feature, ({ Scenario }) => {
  Scenario("Feature files run under Vitest", ({ Given, When, Then }) => {
    let value = 0;
    Given("the number 2", () => {
      value = 2;
    });
    When("it is doubled", () => {
      value *= 2;
    });
    Then("the result is 4", () => {
      expect(value).toBe(4);
    });
  });
});
