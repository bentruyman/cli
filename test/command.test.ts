import { afterEach, describe, expect, it, spyOn } from "bun:test";

import { command } from "../src/command";
import { run } from "../src/index";
import {
  MissingArgumentError,
  InvalidArgumentError,
  InvalidOptionError,
  MissingOptionError,
  MissingSubcommandError,
  UnknownSubcommandError,
  UnknownOptionError,
  ReservedOptionError,
  ValidationError,
  InvalidChoiceError,
} from "../src/errors";

function mockStdin(input: string): () => void {
  const stdin = process.stdin as unknown as { [Symbol.asyncIterator]: unknown };
  const original = stdin[Symbol.asyncIterator];
  stdin[Symbol.asyncIterator] = async function* () {
    yield input;
  };
  return () => {
    stdin[Symbol.asyncIterator] = original;
  };
}

afterEach(() => {
  process.exitCode = 0;
});

describe("command aliases", () => {
  it("invokes subcommand by alias", () => {
    let called = false;

    const checkout = command({
      name: "checkout",
      aliases: ["co", "switch"],
      handler: () => {
        called = true;
      },
    });

    const cli = command({
      name: "git",
      subcommands: [checkout],
    });

    cli.run(["co"]);

    expect(called).toBe(true);
  });

  it("invokes subcommand by any alias", () => {
    let callCount = 0;

    const checkout = command({
      name: "checkout",
      aliases: ["co", "switch"],
      handler: () => {
        callCount++;
      },
    });

    const cli = command({
      name: "git",
      subcommands: [checkout],
    });

    cli.run(["checkout"]);
    cli.run(["co"]);
    cli.run(["switch"]);

    expect(callCount).toBe(3);
  });

  it("passes args to aliased subcommand", () => {
    let receivedBranch: string | undefined;

    const checkout = command({
      name: "checkout",
      aliases: ["co"],
      args: [{ name: "branch", type: "string" }] as const,
      handler: ([branch]) => {
        receivedBranch = branch;
      },
    });

    const cli = command({
      name: "git",
      subcommands: [checkout],
    });

    cli.run(["co", "main"]);

    expect(receivedBranch).toBe("main");
  });

  it("includes aliases in suggestions for unknown subcommand", () => {
    const checkout = command({
      name: "checkout",
      aliases: ["co"],
      handler: () => {},
    });

    const cli = command({
      name: "git",
      subcommands: [checkout],
    });

    // "coo" is close to "co" alias
    expect(() => cli.run(["coo"])).toThrow(UnknownSubcommandError);

    try {
      cli.run(["coo"]);
    } catch (error) {
      if (error instanceof UnknownSubcommandError) {
        expect(error.suggestions).toContain("co");
      }
    }
  });

  it("exposes aliases property", () => {
    const checkout = command({
      name: "checkout",
      aliases: ["co", "switch"],
      handler: () => {},
    });

    expect(checkout.aliases).toEqual(["co", "switch"]);
  });

  it("has undefined aliases when not specified", () => {
    const cmd = command({
      name: "test",
      handler: () => {},
    });

    expect(cmd.aliases).toBeUndefined();
  });
});

describe("command", () => {
  it("executes its handler", () => {
    let executed = false;

    const cmd = command({
      name: "my-cli",
      handler: () => {
        executed = true;
      },
    });

    cmd.run([]);

    expect(executed).toBeTrue();
  });

  it("executes async handlers", async () => {
    let executed = false;

    const cmd = command({
      name: "my-cli",
      handler: async () => {
        await Promise.resolve();
        executed = true;
      },
    });

    await cmd.run([]);

    expect(executed).toBeTrue();
  });

  it("propagates errors from async handlers", async () => {
    const cmd = command({
      name: "my-cli",
      handler: async () => {
        await Promise.resolve();
        throw new Error("async error");
      },
    });

    await expect(cmd.run([])).rejects.toThrow("async error");
  });

  describe("args", () => {
    it("parses 'number' positional args", () => {
      const expected = 9;
      let actual = 0;

      const cmd = command({
        name: "my-cli",
        args: [{ name: "num", type: "number" }],
        handler: (args) => {
          actual = args[0];
        },
      });

      cmd.run([`${expected}`]);

      expect(actual).toBe(expected);
    });

    it("parses 'string' positional args", () => {
      let actual = "";

      const cmd = command({
        name: "my-cli",
        args: [{ name: "str", type: "string" }],
        handler: (args) => {
          actual = args[0];
        },
      });

      cmd.run(["foo"]);

      expect(actual).toBe("foo");
    });

    it("allows positions to be optional", () => {
      let actual: string | undefined;

      const cmd = command({
        name: "my-cli",
        args: [{ name: "str", type: "string", optional: true }],
        handler: (args) => {
          actual = args[0];
        },
      });

      cmd.run([]);

      expect(actual).toBeUndefined();

      cmd.run(["foo"]);

      expect(actual).toBe("foo");
    });

    it("throws an error for missing non-optional positional args", () => {
      const cmd = command({
        name: "my-cli",
        args: [{ name: "str", type: "string", optional: false }],
        handler: () => {},
      });

      expect(() => cmd.run([])).toThrow(MissingArgumentError);
    });

    it("throws an error for number args that are not valid numbers", () => {
      const cmd = command({
        name: "my-cli",
        args: [{ name: "count", type: "number" }],
        handler: () => {},
      });

      expect(() => cmd.run(["abc"])).toThrow(InvalidArgumentError);
    });

    it("treats '-' as a literal string by default", () => {
      let actual = "";

      const cmd = command({
        name: "my-cli",
        args: [{ name: "str", type: "string" }],
        handler: ([str]) => {
          actual = str;
        },
      });

      cmd.run(["-"]);

      expect(actual).toBe("-");
    });

    it("reads stdin for string args that allow stdin", async () => {
      const restore = mockStdin("hello world\n");
      let actual = "";

      try {
        const cmd = command({
          name: "my-cli",
          args: [{ name: "str", type: "string", allowStdin: true }] as const,
          handler: ([str]) => {
            actual = str;
          },
        });

        await cmd.run(["-"]);
      } finally {
        restore();
      }

      expect(actual).toBe("hello world\n");
    });

    it("does not read stdin for normal string values on args that allow stdin", () => {
      let actual = "";

      const cmd = command({
        name: "my-cli",
        args: [{ name: "str", type: "string", allowStdin: true }] as const,
        handler: ([str]) => {
          actual = str;
        },
      });

      cmd.run(["hello world"]);

      expect(actual).toBe("hello world");
    });

    it("validates stdin content after reading it", async () => {
      const restore = mockStdin("valid");
      let validatedValue = "";

      try {
        const cmd = command({
          name: "my-cli",
          args: [
            {
              name: "str",
              type: "string",
              allowStdin: true,
              validate: (value) => {
                validatedValue = value as string;
                return value === "valid" || "Invalid stdin";
              },
            },
          ] as const,
          handler: () => {},
        });

        await cmd.run(["-"]);
      } finally {
        restore();
      }

      expect(validatedValue).toBe("valid");
    });

    it("rejects allowStdin on non-string args", () => {
      expect(() =>
        command({
          name: "my-cli",
          args: [{ name: "count", type: "number", allowStdin: true }] as const,
          handler: () => {},
        }),
      ).toThrow("Argument 'count' can only allow stdin when type is 'string'");
    });

    describe("variadic", () => {
      it("collects remaining args into an array", () => {
        let actual: string[] = [];

        const cmd = command({
          name: "my-cli",
          args: [{ name: "files", type: "string", variadic: true }] as const,
          handler: ([files]) => {
            actual = files;
          },
        });

        cmd.run(["a.txt", "b.txt", "c.txt"]);

        expect(actual).toEqual(["a.txt", "b.txt", "c.txt"]);
      });

      it("works with preceding non-variadic args", () => {
        let dest = "";
        let files: string[] = [];

        const cmd = command({
          name: "copy",
          args: [
            { name: "dest", type: "string" },
            { name: "files", type: "string", variadic: true },
          ] as const,
          handler: ([d, f]) => {
            dest = d;
            files = f;
          },
        });

        cmd.run(["output/", "a.txt", "b.txt"]);

        expect(dest).toBe("output/");
        expect(files).toEqual(["a.txt", "b.txt"]);
      });

      it("converts variadic number args to numbers", () => {
        let actual: number[] = [];

        const cmd = command({
          name: "my-cli",
          args: [{ name: "nums", type: "number", variadic: true }] as const,
          handler: ([nums]) => {
            actual = nums;
          },
        });

        cmd.run(["1", "2", "3"]);

        expect(actual).toEqual([1, 2, 3]);
      });

      it("throws MissingArgumentError for required variadic with no values", () => {
        const cmd = command({
          name: "my-cli",
          args: [{ name: "files", type: "string", variadic: true }] as const,
          handler: () => {},
        });

        expect(() => cmd.run([])).toThrow(MissingArgumentError);
      });

      it("allows empty array for optional variadic", () => {
        let actual: string[] = ["initial"];

        const cmd = command({
          name: "my-cli",
          args: [{ name: "files", type: "string", variadic: true, optional: true }] as const,
          handler: ([files]) => {
            actual = files;
          },
        });

        cmd.run([]);

        expect(actual).toEqual([]);
      });

      it("throws error if variadic is not the last arg", () => {
        expect(() => {
          command({
            name: "my-cli",
            args: [
              { name: "files", type: "string", variadic: true },
              { name: "dest", type: "string" },
            ] as const,
            handler: () => {},
          });
        }).toThrow("Variadic argument 'files' must be the last argument");
      });

      it("throws InvalidArgumentError for invalid number in variadic", () => {
        const cmd = command({
          name: "my-cli",
          args: [{ name: "nums", type: "number", variadic: true }] as const,
          handler: () => {},
        });

        expect(() => cmd.run(["1", "abc", "3"])).toThrow(InvalidArgumentError);
      });

      it("reads stdin for matching values in variadic string args", async () => {
        const restore = mockStdin("from stdin");
        let actual: string[] = [];

        try {
          const cmd = command({
            name: "my-cli",
            args: [{ name: "files", type: "string", variadic: true, allowStdin: true }] as const,
            handler: ([files]) => {
              actual = files;
            },
          });

          await cmd.run(["a.txt", "-", "b.txt"]);
        } finally {
          restore();
        }

        expect(actual).toEqual(["a.txt", "from stdin", "b.txt"]);
      });
    });

    describe("validation", () => {
      it("passes validation when validator returns true", () => {
        let receivedValue = "";

        const cmd = command({
          name: "my-cli",
          args: [
            {
              name: "name",
              type: "string",
              validate: (v) => (v as string).length > 0 || "Name cannot be empty",
            },
          ] as const,
          handler: ([name]) => {
            receivedValue = name as string;
          },
        });

        cmd.run(["test"]);

        expect(receivedValue).toBe("test");
      });

      it("throws ValidationError when validator returns string", () => {
        const cmd = command({
          name: "my-cli",
          args: [
            {
              name: "name",
              type: "string",
              validate: () => "Custom error message",
            },
          ] as const,
          handler: () => {},
        });

        expect(() => cmd.run(["test"])).toThrow(ValidationError);
        expect(() => cmd.run(["test"])).toThrow("Custom error message");
      });

      it("receives typed value in validator (number)", () => {
        let receivedType = "";

        const cmd = command({
          name: "my-cli",
          args: [
            {
              name: "count",
              type: "number",
              validate: (v) => {
                receivedType = typeof v;
                return true;
              },
            },
          ] as const,
          handler: () => {},
        });

        cmd.run(["42"]);

        expect(receivedType).toBe("number");
      });

      it("does not run validation for undefined optional args", () => {
        let validatorCalled = false;

        const cmd = command({
          name: "my-cli",
          args: [
            {
              name: "name",
              type: "string",
              optional: true,
              validate: () => {
                validatorCalled = true;
                return true;
              },
            },
          ] as const,
          handler: () => {},
        });

        cmd.run([]);

        expect(validatorCalled).toBeFalse();
      });

      it("validates each value in variadic args", () => {
        const validatedValues: unknown[] = [];

        const cmd = command({
          name: "my-cli",
          args: [
            {
              name: "nums",
              type: "number",
              variadic: true,
              validate: (v) => {
                validatedValues.push(v);
                return (v as number) > 0 || "Must be positive";
              },
            },
          ] as const,
          handler: () => {},
        });

        cmd.run(["1", "2", "3"]);

        expect(validatedValues).toEqual([1, 2, 3]);
      });

      it("throws for invalid value in variadic args", () => {
        const cmd = command({
          name: "my-cli",
          args: [
            {
              name: "nums",
              type: "number",
              variadic: true,
              validate: (v) => (v as number) < 100 || "Must be less than 100",
            },
          ] as const,
          handler: () => {},
        });

        expect(() => cmd.run(["1", "200", "3"])).toThrow(ValidationError);
        expect(() => cmd.run(["1", "200", "3"])).toThrow("Must be less than 100");
      });
    });

    describe("choices", () => {
      it("accepts valid choice", () => {
        let receivedValue: string | undefined;

        const cmd = command({
          name: "my-cli",
          args: [
            {
              name: "action",
              type: "string",
              choices: ["start", "stop", "restart"] as const,
            },
          ] as const,
          handler: ([action]) => {
            receivedValue = action as string;
          },
        });

        cmd.run(["start"]);

        expect(receivedValue).toBe("start");
      });

      it("rejects invalid choice", () => {
        const cmd = command({
          name: "my-cli",
          args: [
            {
              name: "action",
              type: "string",
              choices: ["start", "stop", "restart"] as const,
            },
          ] as const,
          handler: () => {},
        });

        expect(() => cmd.run(["pause"])).toThrow(InvalidChoiceError);
        expect(() => cmd.run(["pause"])).toThrow("Valid choices: start, stop, restart");
      });

      it("validates stdin content against choices", async () => {
        const restore = mockStdin("start");
        let receivedValue: string | undefined;

        try {
          const cmd = command({
            name: "my-cli",
            args: [
              {
                name: "action",
                type: "string",
                allowStdin: true,
                choices: ["start", "stop"] as const,
              },
            ] as const,
            handler: ([action]) => {
              receivedValue = action;
            },
          });

          await cmd.run(["-"]);
        } finally {
          restore();
        }

        expect(receivedValue).toBe("start");
      });

      it("validates each value in variadic args with choices", () => {
        const cmd = command({
          name: "my-cli",
          args: [
            {
              name: "actions",
              type: "string",
              variadic: true,
              choices: ["start", "stop"] as const,
            },
          ] as const,
          handler: () => {},
        });

        expect(() => cmd.run(["start", "invalid", "stop"])).toThrow(InvalidChoiceError);
      });

      it("works with number choices", () => {
        let receivedValue: number | undefined;

        const cmd = command({
          name: "my-cli",
          args: [
            {
              name: "level",
              type: "number",
              choices: [1, 2, 3] as const,
            },
          ] as const,
          handler: ([level]) => {
            receivedValue = level as number;
          },
        });

        cmd.run(["2"]);
        expect(receivedValue).toBe(2);

        expect(() => cmd.run(["5"])).toThrow(InvalidChoiceError);
      });
    });
  });

  describe("options", () => {
    it("parses 'boolean' options", () => {
      let value: boolean | undefined = false;

      const cmd = command({
        name: "my-cli",
        options: {
          flag: { type: "boolean", long: "flag" },
        },
        handler: (_, { flag }) => {
          value = flag;
        },
      });

      cmd.run(["--flag"]);

      expect(value).toBeTrue();
    });

    it("parses 'number' options", () => {
      let value: number | undefined;

      const cmd = command({
        name: "my-cli",
        options: {
          flag: { type: "number", long: "flag" },
        },
        handler: (_, { flag }) => {
          value = flag;
        },
      });

      cmd.run(["--flag", "67"]);

      expect(value).toBe(67);
    });

    it("parses 'string' options", () => {
      let value: string | undefined;

      const cmd = command({
        name: "my-cli",
        options: {
          flag: { type: "string", long: "flag" },
        },
        handler: (_, { flag }) => {
          value = flag;
        },
      });

      cmd.run(["--flag", "foo"]);

      expect(value).toBe("foo");
    });

    it("throws an error for options not matching the correct data type", () => {
      const cmd = command({
        name: "my-cli",
        options: {
          flag: { type: "number", long: "flag" },
        },
        handler: () => {},
      });

      expect(() => cmd.run(["--flag", "foo"])).toThrow(InvalidOptionError);
    });

    it("throws ReservedOptionError when overriding --help", () => {
      expect(() =>
        command({
          name: "my-cli",
          options: {
            help: { type: "boolean", long: "help" },
          },
          handler: () => {},
        }),
      ).toThrow(ReservedOptionError);
    });

    it("throws ReservedOptionError when overriding -h", () => {
      expect(() =>
        command({
          name: "my-cli",
          options: {
            myHelp: { type: "boolean", long: "my-help", short: "h" },
          },
          handler: () => {},
        }),
      ).toThrow(ReservedOptionError);
    });

    it("throws ReservedOptionError when overriding --version", () => {
      expect(() =>
        command({
          name: "my-cli",
          options: {
            version: { type: "boolean", long: "version" },
          },
          handler: () => {},
        }),
      ).toThrow(ReservedOptionError);
    });

    it("throws ReservedOptionError when overriding -V", () => {
      expect(() =>
        command({
          name: "my-cli",
          options: {
            myVersion: { type: "boolean", long: "my-version", short: "V" },
          },
          handler: () => {},
        }),
      ).toThrow(ReservedOptionError);
    });

    it("throws ReservedOptionError when inherited options override reserved flags", () => {
      const BadOptions = {
        help: { type: "boolean", long: "help" },
      } as const;

      expect(() =>
        command({
          name: "my-cli",
          inherits: BadOptions,
          handler: () => {},
        }),
      ).toThrow(ReservedOptionError);
    });

    it("parses multiple string options into an array", () => {
      let files: string[] = [];

      const cmd = command({
        name: "my-cli",
        options: {
          file: { type: "string", long: "file", short: "f", multiple: true },
        },
        handler: (_, { file }) => {
          files = file;
        },
      });

      cmd.run(["--file", "a.txt", "--file", "b.txt", "--file", "c.txt"]);

      expect(files).toEqual(["a.txt", "b.txt", "c.txt"]);
    });

    it("parses multiple string options using short flag", () => {
      let files: string[] = [];

      const cmd = command({
        name: "my-cli",
        options: {
          file: { type: "string", long: "file", short: "f", multiple: true },
        },
        handler: (_, { file }) => {
          files = file;
        },
      });

      cmd.run(["-f", "a.txt", "-f", "b.txt"]);

      expect(files).toEqual(["a.txt", "b.txt"]);
    });

    it("parses multiple number options into an array", () => {
      let ports: number[] = [];

      const cmd = command({
        name: "my-cli",
        options: {
          port: { type: "number", long: "port", short: "p", multiple: true },
        },
        handler: (_, { port }) => {
          ports = port;
        },
      });

      cmd.run(["--port", "8080", "--port", "3000", "--port", "443"]);

      expect(ports).toEqual([8080, 3000, 443]);
    });

    it("returns empty array when multiple option not provided", () => {
      let files: string[] = ["should be replaced"];

      const cmd = command({
        name: "my-cli",
        options: {
          file: { type: "string", long: "file", multiple: true },
        },
        handler: (_, { file }) => {
          files = file;
        },
      });

      cmd.run([]);

      expect(files).toEqual([]);
    });

    it("wraps single value in array for multiple option", () => {
      let files: string[] = [];

      const cmd = command({
        name: "my-cli",
        options: {
          file: { type: "string", long: "file", multiple: true },
        },
        handler: (_, { file }) => {
          files = file;
        },
      });

      cmd.run(["--file", "only-one.txt"]);

      expect(files).toEqual(["only-one.txt"]);
    });

    it("throws error for invalid number in multiple option", () => {
      const cmd = command({
        name: "my-cli",
        options: {
          port: { type: "number", long: "port", multiple: true },
        },
        handler: () => {},
      });

      expect(() => cmd.run(["--port", "8080", "--port", "abc"])).toThrow(InvalidOptionError);
    });

    it("infers long option name from key when not specified", () => {
      let value: string | undefined;

      const cmd = command({
        name: "my-cli",
        options: {
          myOption: { type: "string" },
        },
        handler: (_, { myOption }) => {
          value = myOption;
        },
      });

      cmd.run(["--myOption", "test-value"]);

      expect(value).toBe("test-value");
    });

    it("uses explicit long over inferred key name", () => {
      let value: string | undefined;

      const cmd = command({
        name: "my-cli",
        options: {
          myOption: { type: "string", long: "custom-name" },
        },
        handler: (_, { myOption }) => {
          value = myOption;
        },
      });

      cmd.run(["--custom-name", "test-value"]);

      expect(value).toBe("test-value");
    });

    it("inferred long works with short option", () => {
      let value: string | undefined;

      const cmd = command({
        name: "my-cli",
        options: {
          output: { type: "string", short: "o" },
        },
        handler: (_, { output }) => {
          value = output;
        },
      });

      // Test short flag
      cmd.run(["-o", "short-value"]);
      expect(value).toBe("short-value");

      // Test inferred long flag
      cmd.run(["--output", "long-value"]);
      expect(value).toBe("long-value");
    });

    it("inferred long works with boolean type", () => {
      let value: boolean | undefined = false;

      const cmd = command({
        name: "my-cli",
        options: {
          verbose: { type: "boolean" },
        },
        handler: (_, { verbose }) => {
          value = verbose;
        },
      });

      cmd.run(["--verbose"]);

      expect(value).toBeTrue();
    });

    it("inferred long works with number type", () => {
      let value: number | undefined;

      const cmd = command({
        name: "my-cli",
        options: {
          port: { type: "number" },
        },
        handler: (_, { port }) => {
          value = port;
        },
      });

      cmd.run(["--port", "8080"]);

      expect(value).toBe(8080);
    });

    it("inferred long works with multiple option", () => {
      let values: string[] = [];

      const cmd = command({
        name: "my-cli",
        options: {
          file: { type: "string", multiple: true },
        },
        handler: (_, { file }) => {
          values = file;
        },
      });

      cmd.run(["--file", "a.txt", "--file", "b.txt"]);

      expect(values).toEqual(["a.txt", "b.txt"]);
    });

    it("throws ReservedOptionError when inferred long matches 'help'", () => {
      expect(() =>
        command({
          name: "my-cli",
          options: {
            help: { type: "boolean" }, // inferred long: "help"
          },
          handler: () => {},
        }),
      ).toThrow(ReservedOptionError);
    });

    it("throws ReservedOptionError when inferred long matches 'version'", () => {
      expect(() =>
        command({
          name: "my-cli",
          options: {
            version: { type: "boolean" }, // inferred long: "version"
          },
          handler: () => {},
        }),
      ).toThrow(ReservedOptionError);
    });

    it("uses default value when option not provided", () => {
      let value: string | undefined;

      const cmd = command({
        name: "my-cli",
        options: {
          output: { type: "string", default: "out.txt" },
        },
        handler: (_, { output }) => {
          value = output;
        },
      });

      cmd.run([]);

      expect(value).toBe("out.txt");
    });

    it("overrides default value when option is provided", () => {
      let value: string | undefined;

      const cmd = command({
        name: "my-cli",
        options: {
          output: { type: "string", default: "out.txt" },
        },
        handler: (_, { output }) => {
          value = output;
        },
      });

      cmd.run(["--output", "custom.txt"]);

      expect(value).toBe("custom.txt");
    });

    it("uses default value for number options", () => {
      let value: number | undefined;

      const cmd = command({
        name: "my-cli",
        options: {
          port: { type: "number", default: 3000 },
        },
        handler: (_, { port }) => {
          value = port;
        },
      });

      cmd.run([]);

      expect(value).toBe(3000);
    });

    it("overrides default number value when option is provided", () => {
      let value: number | undefined;

      const cmd = command({
        name: "my-cli",
        options: {
          port: { type: "number", default: 3000 },
        },
        handler: (_, { port }) => {
          value = port;
        },
      });

      cmd.run(["--port", "8080"]);

      expect(value).toBe(8080);
    });

    it("uses default value for boolean options", () => {
      let value: boolean | undefined = false;

      const cmd = command({
        name: "my-cli",
        options: {
          verbose: { type: "boolean", default: true },
        },
        handler: (_, { verbose }) => {
          value = verbose;
        },
      });

      cmd.run([]);

      expect(value).toBeTrue();
    });

    it("option with default has correct type inference (not undefined)", () => {
      const cmd = command({
        name: "my-cli",
        options: {
          port: { type: "number", default: 3000 },
          output: { type: "string", default: "out.txt" },
          noDefault: { type: "string" },
        },
        handler: (_, opts) => {
          const port: number = opts.port;
          const output: string = opts.output;
          const noDefault: string | undefined = opts.noDefault;

          expect(port).toBe(3000);
          expect(output).toBe("out.txt");
          expect(noDefault).toBeUndefined();
        },
      });

      cmd.run([]);
    });

    it("throws MissingOptionError when required option not provided", () => {
      const cmd = command({
        name: "my-cli",
        options: {
          config: { type: "string", required: true },
        },
        handler: () => {},
      });

      expect(() => cmd.run([])).toThrow(MissingOptionError);
    });

    it("does not throw when required option is provided", () => {
      let value: string | undefined;

      const cmd = command({
        name: "my-cli",
        options: {
          config: { type: "string", required: true },
        },
        handler: (_, { config }) => {
          value = config;
        },
      });

      cmd.run(["--config", "app.json"]);

      expect(value).toBe("app.json");
    });

    it("required option with default does not throw", () => {
      let value: string | undefined;

      const cmd = command({
        name: "my-cli",
        options: {
          config: { type: "string", required: true, default: "default.json" },
        },
        handler: (_, { config }) => {
          value = config;
        },
      });

      cmd.run([]);

      expect(value).toBe("default.json");
    });

    it("required number option throws when not provided", () => {
      const cmd = command({
        name: "my-cli",
        options: {
          port: { type: "number", required: true },
        },
        handler: () => {},
      });

      expect(() => cmd.run([])).toThrow(MissingOptionError);
    });

    it("required option has correct type inference (not undefined)", () => {
      const cmd = command({
        name: "my-cli",
        options: {
          config: { type: "string", required: true },
          optional: { type: "string" },
        },
        handler: (_, opts) => {
          const config: string = opts.config;
          const optional: string | undefined = opts.optional;

          expect(config).toBe("app.json");
          expect(optional).toBeUndefined();
        },
      });

      cmd.run(["--config", "app.json"]);
    });

    describe("negatable", () => {
      it("sets value to true with --flag", () => {
        let actual: boolean | undefined;

        const cmd = command({
          name: "my-cli",
          options: {
            color: { type: "boolean", negatable: true },
          },
          handler: (_, { color }) => {
            actual = color;
          },
        });

        cmd.run(["--color"]);

        expect(actual).toBe(true);
      });

      it("sets value to false with --no-flag", () => {
        let actual: boolean | undefined;

        const cmd = command({
          name: "my-cli",
          options: {
            color: { type: "boolean", negatable: true },
          },
          handler: (_, { color }) => {
            actual = color;
          },
        });

        cmd.run(["--no-color"]);

        expect(actual).toBe(false);
      });

      it("uses undefined when neither is specified", () => {
        let actual: boolean | undefined = true;

        const cmd = command({
          name: "my-cli",
          options: {
            color: { type: "boolean", negatable: true },
          },
          handler: (_, { color }) => {
            actual = color;
          },
        });

        cmd.run([]);

        expect(actual).toBeUndefined();
      });

      it("uses default value when neither is specified", () => {
        let actual: boolean | undefined;

        const cmd = command({
          name: "my-cli",
          options: {
            color: { type: "boolean", negatable: true, default: true },
          },
          handler: (_, { color }) => {
            actual = color;
          },
        });

        cmd.run([]);

        expect(actual).toBe(true);
      });

      it("--no-flag overrides default value", () => {
        let actual: boolean | undefined;

        const cmd = command({
          name: "my-cli",
          options: {
            color: { type: "boolean", negatable: true, default: true },
          },
          handler: (_, { color }) => {
            actual = color;
          },
        });

        cmd.run(["--no-color"]);

        expect(actual).toBe(false);
      });

      it("works with short flag alias", () => {
        let actual: boolean | undefined;

        const cmd = command({
          name: "my-cli",
          options: {
            color: { type: "boolean", short: "c", negatable: true },
          },
          handler: (_, { color }) => {
            actual = color;
          },
        });

        cmd.run(["-c"]);
        expect(actual).toBe(true);

        cmd.run(["--no-color"]);
        expect(actual).toBe(false);
      });
    });

    describe("validation", () => {
      it("passes validation when validator returns true", () => {
        let receivedValue: number | undefined;

        const cmd = command({
          name: "my-cli",
          options: {
            port: {
              type: "number",
              validate: (v) =>
                ((v as number) >= 1 && (v as number) <= 65535) || "Port must be 1-65535",
            },
          },
          handler: (_, { port }) => {
            receivedValue = port;
          },
        });

        cmd.run(["--port", "8080"]);

        expect(receivedValue).toBe(8080);
      });

      it("throws ValidationError when validator returns string", () => {
        const cmd = command({
          name: "my-cli",
          options: {
            port: {
              type: "number",
              validate: (v) =>
                ((v as number) >= 1 && (v as number) <= 65535) || "Port must be 1-65535",
            },
          },
          handler: () => {},
        });

        expect(() => cmd.run(["--port", "99999"])).toThrow(ValidationError);
        expect(() => cmd.run(["--port", "99999"])).toThrow("Port must be 1-65535");
      });

      it("receives typed value in validator", () => {
        let receivedType = "";

        const cmd = command({
          name: "my-cli",
          options: {
            count: {
              type: "number",
              validate: (v) => {
                receivedType = typeof v;
                return true;
              },
            },
          },
          handler: () => {},
        });

        cmd.run(["--count", "42"]);

        expect(receivedType).toBe("number");
      });

      it("does not run validation for undefined optional options", () => {
        let validatorCalled = false;

        const cmd = command({
          name: "my-cli",
          options: {
            name: {
              type: "string",
              validate: () => {
                validatorCalled = true;
                return true;
              },
            },
          },
          handler: () => {},
        });

        cmd.run([]);

        expect(validatorCalled).toBeFalse();
      });

      it("validates each value in multiple options", () => {
        const validatedValues: unknown[] = [];

        const cmd = command({
          name: "my-cli",
          options: {
            port: {
              type: "number",
              multiple: true,
              validate: (v) => {
                validatedValues.push(v);
                return (v as number) > 0 || "Must be positive";
              },
            },
          },
          handler: () => {},
        });

        cmd.run(["--port", "80", "--port", "443", "--port", "8080"]);

        expect(validatedValues).toEqual([80, 443, 8080]);
      });

      it("throws for invalid value in multiple options", () => {
        const cmd = command({
          name: "my-cli",
          options: {
            port: {
              type: "number",
              multiple: true,
              validate: (v) => (v as number) <= 65535 || "Port must be <= 65535",
            },
          },
          handler: () => {},
        });

        expect(() => cmd.run(["--port", "80", "--port", "99999"])).toThrow(ValidationError);
        expect(() => cmd.run(["--port", "80", "--port", "99999"])).toThrow("Port must be <= 65535");
      });

      it("runs validation after type coercion", () => {
        let receivedValue: unknown;

        const cmd = command({
          name: "my-cli",
          options: {
            count: {
              type: "number",
              validate: (v) => {
                receivedValue = v;
                return true;
              },
            },
          },
          handler: () => {},
        });

        cmd.run(["--count", "42"]);

        expect(receivedValue).toBe(42);
        expect(typeof receivedValue).toBe("number");
      });
    });

    describe("choices", () => {
      it("accepts valid choice", () => {
        let receivedValue: string | undefined;

        const cmd = command({
          name: "my-cli",
          options: {
            format: {
              type: "string",
              choices: ["json", "yaml", "toml"] as const,
            },
          },
          handler: (_, { format }) => {
            receivedValue = format as string;
          },
        });

        cmd.run(["--format", "json"]);

        expect(receivedValue).toBe("json");
      });

      it("rejects invalid choice", () => {
        const cmd = command({
          name: "my-cli",
          options: {
            format: {
              type: "string",
              choices: ["json", "yaml", "toml"] as const,
            },
          },
          handler: () => {},
        });

        expect(() => cmd.run(["--format", "xml"])).toThrow(InvalidChoiceError);
        expect(() => cmd.run(["--format", "xml"])).toThrow("Valid choices: json, yaml, toml");
      });

      it("validates each value in multiple options with choices", () => {
        const cmd = command({
          name: "my-cli",
          options: {
            format: {
              type: "string",
              multiple: true,
              choices: ["json", "yaml"] as const,
            },
          },
          handler: () => {},
        });

        expect(() => cmd.run(["--format", "json", "--format", "xml"])).toThrow(InvalidChoiceError);
      });

      it("allows undefined when option is optional", () => {
        let receivedValue: string | undefined = "initial";

        const cmd = command({
          name: "my-cli",
          options: {
            format: {
              type: "string",
              choices: ["json", "yaml"] as const,
            },
          },
          handler: (_, { format }) => {
            receivedValue = format as string | undefined;
          },
        });

        cmd.run([]);

        expect(receivedValue).toBeUndefined();
      });
    });

    describe("environment variables", () => {
      it("uses env var when CLI not provided", () => {
        let receivedValue: string | undefined;

        process.env.TEST_TOKEN = "secret123";

        const cmd = command({
          name: "my-cli",
          options: {
            token: {
              type: "string",
              env: "TEST_TOKEN",
            },
          },
          handler: (_, { token }) => {
            receivedValue = token;
          },
        });

        cmd.run([]);

        expect(receivedValue).toBe("secret123");

        delete process.env.TEST_TOKEN;
      });

      it("CLI overrides env var", () => {
        let receivedValue: string | undefined;

        process.env.TEST_TOKEN = "env-value";

        const cmd = command({
          name: "my-cli",
          options: {
            token: {
              type: "string",
              env: "TEST_TOKEN",
            },
          },
          handler: (_, { token }) => {
            receivedValue = token;
          },
        });

        cmd.run(["--token", "cli-value"]);

        expect(receivedValue).toBe("cli-value");

        delete process.env.TEST_TOKEN;
      });

      it("uses default when neither CLI nor env var provided", () => {
        let receivedValue: string | undefined;

        delete process.env.TEST_TOKEN;

        const cmd = command({
          name: "my-cli",
          options: {
            token: {
              type: "string",
              env: "TEST_TOKEN",
              default: "default-value",
            },
          },
          handler: (_, { token }) => {
            receivedValue = token;
          },
        });

        cmd.run([]);

        expect(receivedValue).toBe("default-value");
      });

      it("parses number env var", () => {
        let receivedValue: number | undefined;

        process.env.TEST_PORT = "8080";

        const cmd = command({
          name: "my-cli",
          options: {
            port: {
              type: "number",
              env: "TEST_PORT",
            },
          },
          handler: (_, { port }) => {
            receivedValue = port;
          },
        });

        cmd.run([]);

        expect(receivedValue).toBe(8080);
        expect(typeof receivedValue).toBe("number");

        delete process.env.TEST_PORT;
      });

      it("throws for invalid number env var", () => {
        process.env.TEST_PORT = "not-a-number";

        const cmd = command({
          name: "my-cli",
          options: {
            port: {
              type: "number",
              env: "TEST_PORT",
            },
          },
          handler: () => {},
        });

        expect(() => cmd.run([])).toThrow(InvalidOptionError);
        expect(() => cmd.run([])).toThrow("must be a number");

        delete process.env.TEST_PORT;
      });

      it("parses boolean env var - true values", () => {
        const trueValues = ["1", "true", "yes", "TRUE", "True", "YES"];

        for (const value of trueValues) {
          let receivedValue: boolean | undefined;

          process.env.TEST_VERBOSE = value;

          const cmd = command({
            name: "my-cli",
            options: {
              verbose: {
                type: "boolean",
                env: "TEST_VERBOSE",
              },
            },
            handler: (_, { verbose }) => {
              receivedValue = verbose;
            },
          });

          cmd.run([]);

          expect(receivedValue).toBe(true);

          delete process.env.TEST_VERBOSE;
        }
      });

      it("parses boolean env var - false values", () => {
        const falseValues = ["0", "false", "no", "anything-else"];

        for (const value of falseValues) {
          let receivedValue: boolean | undefined;

          process.env.TEST_VERBOSE = value;

          const cmd = command({
            name: "my-cli",
            options: {
              verbose: {
                type: "boolean",
                env: "TEST_VERBOSE",
              },
            },
            handler: (_, { verbose }) => {
              receivedValue = verbose;
            },
          });

          cmd.run([]);

          expect(receivedValue).toBe(false);

          delete process.env.TEST_VERBOSE;
        }
      });

      it("env var overrides default", () => {
        let receivedValue: string | undefined;

        process.env.TEST_TOKEN = "env-value";

        const cmd = command({
          name: "my-cli",
          options: {
            token: {
              type: "string",
              env: "TEST_TOKEN",
              default: "default-value",
            },
          },
          handler: (_, { token }) => {
            receivedValue = token;
          },
        });

        cmd.run([]);

        expect(receivedValue).toBe("env-value");

        delete process.env.TEST_TOKEN;
      });

      it("works with negatable boolean and env var", () => {
        let receivedValue: boolean | undefined;

        process.env.TEST_COLOR = "true";

        const cmd = command({
          name: "my-cli",
          options: {
            color: {
              type: "boolean",
              negatable: true,
              env: "TEST_COLOR",
            },
          },
          handler: (_, { color }) => {
            receivedValue = color;
          },
        });

        cmd.run([]);

        expect(receivedValue).toBe(true);

        delete process.env.TEST_COLOR;
      });

      it("CLI --no-flag overrides env var", () => {
        let receivedValue: boolean | undefined;

        process.env.TEST_COLOR = "true";

        const cmd = command({
          name: "my-cli",
          options: {
            color: {
              type: "boolean",
              negatable: true,
              env: "TEST_COLOR",
            },
          },
          handler: (_, { color }) => {
            receivedValue = color;
          },
        });

        cmd.run(["--no-color"]);

        expect(receivedValue).toBe(false);

        delete process.env.TEST_COLOR;
      });
    });
  });

  describe("full", () => {
    it("runs a command with args and options", () => {
      let pathArg = "";
      let fooOpt: boolean | undefined = false;
      let barOpt: number | undefined;
      let quxxOpt: string | undefined;

      const cmd = command({
        name: "my-cli",
        version: "1.0.0",
        args: [
          {
            name: "path",
            description: "path to a file",
            type: "string",
          },
        ],
        options: {
          foo: { type: "boolean", long: "foo" },
          bar: { type: "number", long: "bar", short: "b" },
          baz: { type: "number", long: "baz", short: "z" },
          quxx: { type: "string", long: "quxx", short: "x" },
        },
        handler: (args, { foo, bar, quxx }) => {
          pathArg = args[0];
          fooOpt = foo;
          barOpt = bar;
          quxxOpt = quxx;
        },
      });
      cmd.run(["--foo", "--bar", "9", "-x", "str", "/path/to/file"]);

      expect(pathArg).toBe("/path/to/file");
      expect(fooOpt).toBeTrue();
      expect(barOpt).toBe(9);
      expect(quxxOpt).toBe("str");
    });
  });
});

describe("run", () => {
  describe("help", () => {
    it("shows help and skips handler when --help is passed", () => {
      let executed = false;
      const stdoutSpy = spyOn(process.stdout, "write").mockImplementation(() => true);

      const cmd = command({
        name: "my-cli",
        description: "Test CLI",
        handler: () => {
          executed = true;
        },
      });

      run(cmd, ["--help"]);

      expect(executed).toBeFalse();
      expect(stdoutSpy).toHaveBeenCalled();
      expect(stdoutSpy.mock.calls[0]?.[0]).toContain("Test CLI");

      stdoutSpy.mockRestore();
    });

    it("shows help and skips handler when -h is passed", () => {
      let executed = false;
      const stdoutSpy = spyOn(process.stdout, "write").mockImplementation(() => true);

      const cmd = command({
        name: "my-cli",
        description: "Test CLI",
        handler: () => {
          executed = true;
        },
      });

      run(cmd, ["-h"]);

      expect(executed).toBeFalse();
      expect(stdoutSpy).toHaveBeenCalled();

      stdoutSpy.mockRestore();
    });

    it("runs handler when no help flag is passed", () => {
      let executed = false;

      const cmd = command({
        name: "my-cli",
        handler: () => {
          executed = true;
        },
      });

      run(cmd, []);

      expect(executed).toBeTrue();
    });

    it("shows help and skips handler when Command.run receives --help", () => {
      let executed = false;
      const stdoutSpy = spyOn(process.stdout, "write").mockImplementation(() => true);

      const cmd = command({
        name: "my-cli",
        description: "Test CLI",
        handler: () => {
          executed = true;
        },
      });

      cmd.run(["--help"]);

      expect(executed).toBeFalse();
      expect(stdoutSpy).toHaveBeenCalled();
      expect(stdoutSpy.mock.calls[0]?.[0]).toContain("Test CLI");

      stdoutSpy.mockRestore();
    });

    it("shows help instead of treating --help as missing required variadic arg", () => {
      let executed = false;
      const stdoutSpy = spyOn(process.stdout, "write").mockImplementation(() => true);

      const cmd = command({
        name: "my-cli",
        description: "Variadic CLI",
        args: [{ name: "files", type: "string", variadic: true }] as const,
        handler: () => {
          executed = true;
        },
      });

      expect(() => cmd.run(["--help"])).not.toThrow();
      expect(executed).toBeFalse();
      expect(stdoutSpy).toHaveBeenCalled();
      expect(stdoutSpy.mock.calls[0]?.[0]).toContain("Variadic CLI");

      stdoutSpy.mockRestore();
    });

    it("passes literal --help through to variadic args after --", async () => {
      let files: string[] = [];

      const cmd = command({
        name: "my-cli",
        args: [{ name: "files", type: "string", variadic: true }] as const,
        handler: ([receivedFiles]) => {
          files = receivedFiles;
        },
      });

      await run(cmd, ["--", "--help", "foo"]);

      expect(files).toEqual(["--help", "foo"]);
    });

    it("routes Command.run help to the correct subcommand", () => {
      const stdoutSpy = spyOn(process.stdout, "write").mockImplementation(() => true);

      const add = command({
        name: "add",
        description: "Add subcommand help",
        handler: () => {},
      });

      const cli = command({
        name: "my-cli",
        description: "Parent CLI help",
        subcommands: [add],
      });

      cli.run(["add", "--help"]);

      expect(stdoutSpy).toHaveBeenCalled();
      expect(stdoutSpy.mock.calls[0]?.[0]).toContain("Add subcommand help");
      expect(stdoutSpy.mock.calls[0]?.[0]).not.toContain("Parent CLI help");

      stdoutSpy.mockRestore();
    });

    it("routes hybrid Command.run help to the correct subcommand", () => {
      const stdoutSpy = spyOn(process.stdout, "write").mockImplementation(() => true);

      const add = command({
        name: "add",
        description: "Add subcommand help",
        handler: () => {},
      });

      const cli = command({
        name: "my-cli",
        description: "Hybrid CLI help",
        subcommands: [add],
        handler: () => {},
      });

      cli.run(["add", "--help"]);

      expect(stdoutSpy).toHaveBeenCalled();
      expect(stdoutSpy.mock.calls[0]?.[0]).toContain("Add subcommand help");
      expect(stdoutSpy.mock.calls[0]?.[0]).not.toContain("Hybrid CLI help");

      stdoutSpy.mockRestore();
    });

    it("routes nested Command.run help through interleaved parent options", () => {
      const stdoutSpy = spyOn(process.stdout, "write").mockImplementation(() => true);

      const deep = command({
        name: "deep",
        description: "Deep subcommand help",
        handler: () => {},
      });

      const level2 = command({
        name: "level2",
        description: "Level 2 help",
        options: {
          verbose: { type: "boolean", long: "verbose" },
        },
        subcommands: [deep],
      });

      const level1 = command({
        name: "level1",
        description: "Level 1 help",
        options: {
          verbose: { type: "boolean", long: "verbose" },
        },
        subcommands: [level2],
      });

      const root = command({
        name: "root",
        description: "Root help",
        options: {
          global: { type: "boolean", long: "global" },
        },
        subcommands: [level1],
      });

      root.run(["--global", "level1", "--verbose", "level2", "deep", "--help"]);

      expect(stdoutSpy).toHaveBeenCalled();
      expect(stdoutSpy.mock.calls[0]?.[0]).toContain("Deep subcommand help");
      expect(stdoutSpy.mock.calls[0]?.[0]).not.toContain("Level 1 help");
      expect(stdoutSpy.mock.calls[0]?.[0]).not.toContain("Root help");

      stdoutSpy.mockRestore();
    });

    it("routes nested run() help through interleaved parent options", async () => {
      const stdoutSpy = spyOn(process.stdout, "write").mockImplementation(() => true);

      const deep = command({
        name: "deep",
        description: "Deep subcommand help",
        handler: () => {},
      });

      const level2 = command({
        name: "level2",
        description: "Level 2 help",
        options: {
          verbose: { type: "boolean", long: "verbose" },
        },
        subcommands: [deep],
      });

      const level1 = command({
        name: "level1",
        description: "Level 1 help",
        options: {
          verbose: { type: "boolean", long: "verbose" },
        },
        subcommands: [level2],
      });

      const root = command({
        name: "root",
        description: "Root help",
        options: {
          global: { type: "boolean", long: "global" },
        },
        subcommands: [level1],
      });

      await run(root, ["--global", "level1", "--verbose", "level2", "deep", "--help"]);

      expect(stdoutSpy).toHaveBeenCalled();
      expect(stdoutSpy.mock.calls[0]?.[0]).toContain("Deep subcommand help");
      expect(stdoutSpy.mock.calls[0]?.[0]).not.toContain("Level 1 help");
      expect(stdoutSpy.mock.calls[0]?.[0]).not.toContain("Root help");

      stdoutSpy.mockRestore();
    });
  });

  describe("version", () => {
    it("shows version and skips handler when --version is passed", () => {
      let executed = false;
      const stdoutSpy = spyOn(process.stdout, "write").mockImplementation(() => true);

      const cmd = command({
        name: "my-cli",
        version: "1.2.3",
        handler: () => {
          executed = true;
        },
      });

      run(cmd, ["--version"]);

      expect(executed).toBeFalse();
      expect(stdoutSpy).toHaveBeenCalled();
      expect(stdoutSpy.mock.calls[0]?.[0]).toContain("1.2.3");

      stdoutSpy.mockRestore();
    });

    it("shows version and skips handler when -V is passed", () => {
      let executed = false;
      const stdoutSpy = spyOn(process.stdout, "write").mockImplementation(() => true);

      const cmd = command({
        name: "my-cli",
        version: "1.2.3",
        handler: () => {
          executed = true;
        },
      });

      run(cmd, ["-V"]);

      expect(executed).toBeFalse();
      expect(stdoutSpy).toHaveBeenCalled();
      expect(stdoutSpy.mock.calls[0]?.[0]).toContain("1.2.3");

      stdoutSpy.mockRestore();
    });

    it("shows error when version flag passed but no version defined", () => {
      let executed = false;
      const stderrSpy = spyOn(process.stderr, "write").mockImplementation(() => true);

      const cmd = command({
        name: "my-cli",
        handler: () => {
          executed = true;
        },
      });

      run(cmd, ["--version"]);

      expect(executed).toBeFalse();
      expect(stderrSpy).toHaveBeenCalled();
      expect(stderrSpy.mock.calls[0]?.[0]).toContain("no version specified");

      stderrSpy.mockRestore();
    });
  });
});

describe("subcommands", () => {
  describe("routing", () => {
    it("routes to a single-level subcommand", () => {
      let executed = false;
      let receivedName = "";

      const add = command({
        name: "add",
        args: [{ name: "name", type: "string" }] as const,
        handler: ([name]) => {
          executed = true;
          receivedName = name;
        },
      });

      const cli = command({
        name: "cli",
        subcommands: [add],
      });

      cli.run(["add", "foo"]);

      expect(executed).toBeTrue();
      expect(receivedName).toBe("foo");
    });

    it("routes stdin args to a subcommand", async () => {
      const restore = mockStdin("from stdin");
      let receivedName = "";

      try {
        const add = command({
          name: "add",
          args: [{ name: "name", type: "string", allowStdin: true }] as const,
          handler: ([name]) => {
            receivedName = name;
          },
        });

        const cli = command({
          name: "cli",
          subcommands: [add],
        });

        await cli.run(["add", "-"]);
      } finally {
        restore();
      }

      expect(receivedName).toBe("from stdin");
    });

    it("routes to a nested subcommand (2 levels)", () => {
      let executed = false;
      let receivedUrl = "";

      const add = command({
        name: "add",
        args: [{ name: "url", type: "string" }] as const,
        handler: ([url]) => {
          executed = true;
          receivedUrl = url;
        },
      });

      const remote = command({
        name: "remote",
        subcommands: [add],
      });

      const git = command({
        name: "git",
        subcommands: [remote],
      });

      git.run(["remote", "add", "https://example.com"]);

      expect(executed).toBeTrue();
      expect(receivedUrl).toBe("https://example.com");
    });

    it("routes to deeply nested subcommand (3+ levels)", () => {
      let executed = false;

      const deep = command({
        name: "deep",
        handler: () => {
          executed = true;
        },
      });

      const level2 = command({
        name: "level2",
        subcommands: [deep],
      });

      const level1 = command({
        name: "level1",
        subcommands: [level2],
      });

      const root = command({
        name: "root",
        subcommands: [level1],
      });

      root.run(["level1", "level2", "deep"]);

      expect(executed).toBeTrue();
    });
  });

  describe("option values reach subcommands verbatim", () => {
    // A parent only declares its own options to mri, so every option belonging
    // to a subcommand went through mri's numeric coercion on the way past.
    // Rebuilding argv from the parsed values then wrote that coercion back in,
    // and the subcommand had no way to know the value had ever been anything
    // else. A flat command was unaffected, which is what made this hard to see.
    function captureTitle(argv: string[]): string | undefined {
      let received: string | undefined;

      const sub = command({
        name: "update",
        options: { title: { type: "string", long: "title" } },
        handler: (_args, options) => {
          received = options.title;
        },
      });

      const cli = command({
        name: "cli",
        subcommands: [command({ name: "chore", subcommands: [sub] })],
      });

      cli.run(argv);

      return received;
    }

    it("preserves an empty string rather than coercing it to zero", () => {
      expect(captureTitle(["chore", "update", "--title", ""])).toBe("");
    });

    it("preserves numeric-looking strings exactly as typed", () => {
      // These used to arrive as Number(value): "7", "1000", "16", "1.5", "5".
      expect(captureTitle(["chore", "update", "--title", "007"])).toBe("007");
      expect(captureTitle(["chore", "update", "--title", "1e3"])).toBe("1e3");
      expect(captureTitle(["chore", "update", "--title", "0x10"])).toBe("0x10");
      expect(captureTitle(["chore", "update", "--title", "1.50"])).toBe("1.50");
      expect(captureTitle(["chore", "update", "--title", "+5"])).toBe("+5");
    });

    it("agrees with the flat command that always got this right", () => {
      let flatReceived: string | undefined;

      const flat = command({
        name: "cli",
        options: { title: { type: "string", long: "title" } },
        handler: (_args, options) => {
          flatReceived = options.title;
        },
      });

      flat.run(["--title", "007"]);

      expect(flatReceived).toBe(captureTitle(["chore", "update", "--title", "007"]));
    });

    it("still strips the parent's own options and passes them as inherited", () => {
      let received: { title?: string; apiUrl?: string } = {};

      const sub = command({
        name: "update",
        options: { title: { type: "string", long: "title" } },
        handler: (_args, options) => {
          received = options as { title?: string; apiUrl?: string };
        },
      });

      const cli = command({
        name: "cli",
        options: { apiUrl: { type: "string", long: "api-url" } },
        subcommands: [sub],
      });

      cli.run(["--api-url", "http://example", "update", "--title", ""]);

      expect(received.title).toBe("");
    });

    it("passes boolean flags and `--opt=value` through unchanged", () => {
      let received: { title?: string; verbose?: boolean } = {};

      const sub = command({
        name: "update",
        options: {
          title: { type: "string", long: "title" },
          verbose: { type: "boolean", long: "verbose" },
        },
        handler: (_args, options) => {
          received = options as { title?: string; verbose?: boolean };
        },
      });

      const cli = command({ name: "cli", subcommands: [sub] });

      cli.run(["update", "--title=", "--verbose"]);

      expect(received.title).toBe("");
      expect(received.verbose).toBe(true);
    });
  });

  describe("errors", () => {
    it("throws MissingSubcommandError when no subcommand provided", () => {
      const add = command({
        name: "add",
        handler: () => {},
      });

      const cli = command({
        name: "cli",
        subcommands: [add],
      });

      expect(() => cli.run([])).toThrow(MissingSubcommandError);
    });

    it("shows nested parent command help when subcommand missing", () => {
      const stdoutSpy = spyOn(process.stdout, "write").mockImplementation(() => true);

      const leaf = command({
        name: "leaf",
        description: "A leaf command",
        handler: () => {},
      });

      const nested = command({
        name: "nested",
        description: "Nested parent description",
        subcommands: [leaf],
      });

      const cli = command({
        name: "cli",
        description: "Root CLI description",
        subcommands: [nested],
      });

      run(cli, ["nested"]);

      expect(stdoutSpy).toHaveBeenCalled();
      const output = stdoutSpy.mock.calls.map((c) => c[0]).join("");
      // Should show nested command's help, not root's help
      expect(output).toContain("Nested parent description");
      expect(output).toContain("leaf");
      expect(output).not.toContain("Root CLI description");

      expect(process.exitCode).not.toBe(1);

      stdoutSpy.mockRestore();
    });

    it("throws UnknownSubcommandError for unknown subcommand", () => {
      const add = command({
        name: "add",
        handler: () => {},
      });

      const cli = command({
        name: "cli",
        subcommands: [add],
      });

      expect(() => cli.run(["unknown"])).toThrow(UnknownSubcommandError);
    });
  });

  describe("help", () => {
    it("shows parent command help with subcommand list", () => {
      const add = command({
        name: "add",
        description: "Add an item",
        handler: () => {},
      });

      const remove = command({
        name: "remove",
        description: "Remove an item",
        handler: () => {},
      });

      const cli = command({
        name: "cli",
        description: "Parent CLI",
        subcommands: [add, remove],
      });

      const helpText = cli.help();

      expect(helpText).toContain("Parent CLI");
      expect(helpText).toContain("Commands:");
      expect(helpText).toContain("add");
      expect(helpText).toContain("Add an item");
      expect(helpText).toContain("remove");
      expect(helpText).toContain("Remove an item");
    });

    it("routes --help to the correct subcommand", () => {
      const stdoutSpy = spyOn(process.stdout, "write").mockImplementation(() => true);

      const add = command({
        name: "add",
        description: "Add subcommand help",
        args: [{ name: "name", type: "string" }] as const,
        handler: () => {},
      });

      const cli = command({
        name: "cli",
        description: "Parent CLI help",
        subcommands: [add],
      });

      run(cli, ["add", "--help"]);

      expect(stdoutSpy).toHaveBeenCalled();
      const output = stdoutSpy.mock.calls[0]?.[0] as string;
      expect(output).toContain("Add subcommand help");
      expect(output).not.toContain("Commands:");

      stdoutSpy.mockRestore();
    });
  });

  describe("isParent", () => {
    it("returns true for parent commands", () => {
      const child = command({
        name: "child",
        handler: () => {},
      });

      const parent = command({
        name: "parent",
        subcommands: [child],
      });

      expect(parent.isParent()).toBeTrue();
    });

    it("returns false for leaf commands", () => {
      const leaf = command({
        name: "leaf",
        handler: () => {},
      });

      expect(leaf.isParent()).toBeFalse();
    });
  });

  describe("inherited options", () => {
    it("passes parent options to child handler", () => {
      let receivedVerbose: boolean | undefined = false;
      let receivedForce: boolean | undefined = false;

      const GlobalOptions = {
        verbose: { type: "boolean", long: "verbose", short: "v" },
      } as const;

      const deploy = command({
        name: "deploy",
        inherits: GlobalOptions,
        options: {
          force: { type: "boolean", long: "force", short: "f" },
        },
        handler: (_, { verbose, force }) => {
          receivedVerbose = verbose;
          receivedForce = force;
        },
      });

      const cli = command({
        name: "cli",
        options: GlobalOptions,
        subcommands: [deploy],
      });

      cli.run(["deploy", "--verbose", "--force"]);

      expect(receivedVerbose).toBeTrue();
      expect(receivedForce).toBeTrue();
    });

    it("handles multi-level inheritance", () => {
      let receivedDebug: boolean | undefined = false;
      let receivedService: string | undefined;
      let receivedTail: number | undefined;

      const RootOptions = {
        debug: { type: "boolean", long: "debug" },
      } as const;

      const ServiceOptions = {
        ...RootOptions,
        service: { type: "string", long: "service", short: "s" },
      } as const;

      const logs = command({
        name: "logs",
        inherits: ServiceOptions,
        options: {
          tail: { type: "number", long: "tail", short: "n" },
        },
        handler: (_, opts) => {
          receivedDebug = opts.debug;
          receivedService = opts.service;
          receivedTail = opts.tail;
        },
      });

      const service = command({
        name: "service",
        options: ServiceOptions,
        subcommands: [logs],
      });

      const root = command({
        name: "root",
        options: RootOptions,
        subcommands: [service],
      });

      root.run(["service", "logs", "--debug", "--service", "api", "--tail", "100"]);

      expect(receivedDebug).toBeTrue();
      expect(receivedService).toBe("api");
      expect(receivedTail).toBe(100);
    });

    it("throws error when inherited and own options conflict", () => {
      const ParentOptions = {
        verbose: { type: "boolean", long: "verbose" },
      } as const;

      expect(() =>
        command({
          name: "child",
          inherits: ParentOptions,
          options: {
            verbose: { type: "boolean", long: "verbose" }, // Conflict!
          },
          handler: () => {},
        }),
      ).toThrow("Option keys conflict with inherited: verbose");
    });

    it("works without inherits (backward compatible)", () => {
      let receivedFlag: boolean | undefined = false;

      const cmd = command({
        name: "standalone",
        options: {
          flag: { type: "boolean", long: "flag" },
        },
        handler: (_, { flag }) => {
          receivedFlag = flag;
        },
      });

      cmd.run(["--flag"]);

      expect(receivedFlag).toBeTrue();
    });

    it("shows inherited options in help text", () => {
      const GlobalOptions = {
        verbose: { type: "boolean", long: "verbose", description: "Enable verbose output" },
      } as const;

      const deploy = command({
        name: "deploy",
        description: "Deploy the app",
        inherits: GlobalOptions,
        options: {
          force: { type: "boolean", long: "force", description: "Force deploy" },
        },
        handler: () => {},
      });

      const helpText = deploy.help();

      expect(helpText).toContain("Global Options:");
      expect(helpText).toContain("--verbose");
      expect(helpText).toContain("Enable verbose output");
      expect(helpText).toContain("Options:");
      expect(helpText).toContain("--force");
      expect(helpText).toContain("Force deploy");
    });

    it("supports flags before subcommand name", () => {
      let receivedVerbose: boolean | undefined = false;
      let receivedForce: boolean | undefined = false;

      const GlobalOptions = {
        verbose: { type: "boolean", long: "verbose", short: "v" },
      } as const;

      const deploy = command({
        name: "deploy",
        inherits: GlobalOptions,
        options: {
          force: { type: "boolean", long: "force", short: "f" },
        },
        handler: (_, { verbose, force }) => {
          receivedVerbose = verbose;
          receivedForce = force;
        },
      });

      const cli = command({
        name: "cli",
        options: GlobalOptions,
        subcommands: [deploy],
      });

      // Flags can appear before subcommand: cli --verbose deploy --force
      cli.run(["--verbose", "deploy", "--force"]);

      expect(receivedVerbose).toBeTrue();
      expect(receivedForce).toBeTrue();
    });

    it("provides type inference for inherited options in handler", () => {
      const GlobalOptions = {
        verbose: { type: "boolean", long: "verbose" },
        count: { type: "number", long: "count" },
        name: { type: "string", long: "name" },
      } as const;

      let capturedVerbose: boolean | undefined = false;
      let capturedCount: number | undefined;
      let capturedName: string | undefined;
      let capturedOwn: boolean | undefined = false;

      const child = command({
        name: "child",
        inherits: GlobalOptions,
        options: {
          own: { type: "boolean", long: "own" },
        },
        handler: (_, opts) => {
          capturedVerbose = opts.verbose;
          capturedCount = opts.count;
          capturedName = opts.name;
          capturedOwn = opts.own;
        },
      });

      child.run(["--verbose", "--count", "42", "--name", "test", "--own"]);

      expect(capturedVerbose).toBeTrue();
      expect(capturedCount).toBe(42);
      expect(capturedName).toBe("test");
      expect(capturedOwn).toBeTrue();
    });
  });

  describe("suggestions", () => {
    describe("subcommands", () => {
      it("includes suggestions in UnknownSubcommandError for typos", () => {
        const add = command({
          name: "add",
          handler: () => {},
        });

        const list = command({
          name: "list",
          handler: () => {},
        });

        const remove = command({
          name: "remove",
          handler: () => {},
        });

        const cli = command({
          name: "cli",
          subcommands: [add, list, remove],
        });

        try {
          cli.run(["addd"]);
          expect.unreachable("Should have thrown");
        } catch (error) {
          expect(error).toBeInstanceOf(UnknownSubcommandError);
          const e = error as UnknownSubcommandError;
          expect(e.suggestions).toContain("add");
          expect(e.message).toContain("Did you mean 'add'?");
        }
      });

      it("falls back to available list when no good suggestions", () => {
        const add = command({
          name: "add",
          handler: () => {},
        });

        const cli = command({
          name: "cli",
          subcommands: [add],
        });

        try {
          cli.run(["xyz"]);
          expect.unreachable("Should have thrown");
        } catch (error) {
          expect(error).toBeInstanceOf(UnknownSubcommandError);
          const e = error as UnknownSubcommandError;
          expect(e.suggestions).toEqual([]);
          expect(e.message).toContain("Available: add");
        }
      });
    });

    describe("unknown options", () => {
      it("throws UnknownOptionError for unknown long flag", () => {
        const cmd = command({
          name: "test",
          options: {
            verbose: { type: "boolean", long: "verbose" },
          },
          handler: () => {},
        });

        expect(() => cmd.run(["--unknown"])).toThrow(UnknownOptionError);
      });

      it("throws UnknownOptionError for unknown short flag", () => {
        const cmd = command({
          name: "test",
          options: {
            verbose: { type: "boolean", long: "verbose", short: "v" },
          },
          handler: () => {},
        });

        expect(() => cmd.run(["-x"])).toThrow(UnknownOptionError);
      });

      it("includes suggestions for typos in flags", () => {
        const cmd = command({
          name: "test",
          options: {
            verbose: { type: "boolean", long: "verbose" },
            debug: { type: "boolean", long: "debug" },
          },
          handler: () => {},
        });

        try {
          cmd.run(["--vrebose"]);
          expect.unreachable("Should have thrown");
        } catch (error) {
          expect(error).toBeInstanceOf(UnknownOptionError);
          const e = error as UnknownOptionError;
          expect(e.suggestions).toContain("verbose");
          expect(e.message).toContain("Did you mean 'verbose'?");
        }
      });

      it("does not throw for known flags", () => {
        let executed = false;

        const cmd = command({
          name: "test",
          options: {
            verbose: { type: "boolean", long: "verbose", short: "v" },
          },
          handler: () => {
            executed = true;
          },
        });

        cmd.run(["--verbose"]);
        expect(executed).toBeTrue();
      });

      it("does not throw for built-in --help flag", () => {
        const stdoutSpy = spyOn(process.stdout, "write").mockImplementation(() => true);

        const cmd = command({
          name: "test",
          handler: () => {},
        });

        run(cmd, ["--help"]);

        stdoutSpy.mockRestore();
      });

      it("does not throw for built-in --version flag", () => {
        const stdoutSpy = spyOn(process.stdout, "write").mockImplementation(() => true);

        const cmd = command({
          name: "test",
          version: "1.0.0",
          handler: () => {},
        });

        run(cmd, ["--version"]);

        stdoutSpy.mockRestore();
      });

      it("recognizes negatable boolean flags as valid", () => {
        let receivedColor: boolean | undefined = true;

        const cmd = command({
          name: "test",
          options: {
            color: { type: "boolean", long: "color", negatable: true },
          },
          handler: (_, { color }) => {
            receivedColor = color;
          },
        });

        cmd.run(["--no-color"]);
        expect(receivedColor).toBeFalse();
      });
    });
  });

  describe("groups", () => {
    it("stores groups property on command", () => {
      const init = command({ name: "init", handler: () => {} });
      const build = command({ name: "build", handler: () => {} });

      const cli = command({
        name: "cli",
        groups: {
          Project: ["init", "build"],
        },
        subcommands: [init, build],
      });

      expect(cli.groups).toEqual({ Project: ["init", "build"] });
    });

    it("throws error when group references unknown subcommand", () => {
      const init = command({ name: "init", handler: () => {} });

      expect(() =>
        command({
          name: "cli",
          groups: {
            Project: ["init", "unknown"],
          },
          subcommands: [init],
        }),
      ).toThrow("Group 'Project' references unknown subcommand 'unknown'");
    });

    it("throws error when command is assigned to multiple groups", () => {
      const init = command({ name: "init", handler: () => {} });

      expect(() =>
        command({
          name: "cli",
          groups: {
            Project: ["init"],
            Other: ["init"],
          },
          subcommands: [init],
        }),
      ).toThrow("Subcommand 'init' is assigned to multiple groups");
    });

    it("allows undefined groups", () => {
      const init = command({ name: "init", handler: () => {} });

      const cli = command({
        name: "cli",
        subcommands: [init],
      });

      expect(cli.groups).toBeUndefined();
    });

    it("allows empty groups object", () => {
      const init = command({ name: "init", handler: () => {} });

      const cli = command({
        name: "cli",
        groups: {},
        subcommands: [init],
      });

      expect(cli.groups).toEqual({});
    });
  });

  describe("examples", () => {
    it("stores examples property on leaf command", () => {
      const cmd = command({
        name: "cli",
        examples: ["cli init myapp", "cli build --prod"],
        handler: () => {},
      });

      expect(cmd.examples).toEqual(["cli init myapp", "cli build --prod"]);
    });

    it("stores examples property on parent command", () => {
      const init = command({ name: "init", handler: () => {} });

      const cli = command({
        name: "cli",
        examples: ["cli init myapp"],
        subcommands: [init],
      });

      expect(cli.examples).toEqual(["cli init myapp"]);
    });

    it("allows mixed example formats", () => {
      const cmd = command({
        name: "cli",
        examples: ["cli init", { command: "cli build", description: "Build the project" }],
        handler: () => {},
      });

      expect(cmd.examples).toHaveLength(2);
      expect(cmd.examples![0]).toBe("cli init");
      expect(cmd.examples![1]).toEqual({ command: "cli build", description: "Build the project" });
    });

    it("allows undefined examples", () => {
      const cmd = command({
        name: "cli",
        handler: () => {},
      });

      expect(cmd.examples).toBeUndefined();
    });
  });
});

describe("hybrid commands", () => {
  describe("routing", () => {
    it("dispatches to subcommand by name", () => {
      let subCalled = false;
      let handlerCalled = false;

      const sub = command({
        name: "sub",
        handler: () => {
          subCalled = true;
        },
      });

      const cli = command({
        name: "cli",
        subcommands: [sub],
        handler: () => {
          handlerCalled = true;
        },
      });

      cli.run(["sub"]);

      expect(subCalled).toBeTrue();
      expect(handlerCalled).toBeFalse();
    });

    it("dispatches to subcommand by alias", () => {
      let subCalled = false;

      const sub = command({
        name: "checkout",
        aliases: ["co"],
        handler: () => {
          subCalled = true;
        },
      });

      const cli = command({
        name: "cli",
        subcommands: [sub],
        handler: () => {},
      });

      cli.run(["co"]);

      expect(subCalled).toBeTrue();
    });

    it("runs handler when no args provided", () => {
      let handlerCalled = false;

      const sub = command({
        name: "sub",
        handler: () => {},
      });

      const cli = command({
        name: "cli",
        subcommands: [sub],
        handler: () => {
          handlerCalled = true;
        },
      });

      cli.run([]);

      expect(handlerCalled).toBeTrue();
    });

    it("runs handler when first positional is not a subcommand", () => {
      let receivedArg: string | undefined;

      const sub = command({
        name: "sub",
        handler: () => {},
      });

      const cli = command({
        name: "cli",
        args: [{ name: "name", type: "string", optional: true }] as const,
        subcommands: [sub],
        handler: ([name]) => {
          receivedArg = name;
        },
      });

      cli.run(["hello"]);

      expect(receivedArg).toBe("hello");
    });
  });

  describe("args and options", () => {
    it("handler receives typed args and options", () => {
      let receivedName: string | undefined;
      let receivedVerbose: boolean | undefined = false;

      const sub = command({
        name: "sub",
        handler: () => {},
      });

      const cli = command({
        name: "cli",
        args: [{ name: "name", type: "string" }] as const,
        options: {
          verbose: { type: "boolean" },
        },
        subcommands: [sub],
        handler: ([name], { verbose }) => {
          receivedName = name;
          receivedVerbose = verbose;
        },
      });

      cli.run(["--verbose", "myarg"]);

      expect(receivedName).toBe("myarg");
      expect(receivedVerbose).toBeTrue();
    });

    it("subcommands receive inherited options", () => {
      let receivedVerbose: boolean | undefined = false;

      const GlobalOptions = {
        verbose: { type: "boolean" },
      } as const;

      const deploy = command({
        name: "deploy",
        inherits: GlobalOptions,
        handler: (_, { verbose }) => {
          receivedVerbose = verbose;
        },
      });

      const cli = command({
        name: "cli",
        options: GlobalOptions,
        subcommands: [deploy],
        handler: () => {},
      });

      cli.run(["--verbose", "deploy"]);

      expect(receivedVerbose).toBeTrue();
    });
  });

  describe("errors", () => {
    it("does NOT throw MissingSubcommandError when no args", () => {
      let handlerCalled = false;

      const sub = command({
        name: "sub",
        handler: () => {},
      });

      const cli = command({
        name: "cli",
        subcommands: [sub],
        handler: () => {
          handlerCalled = true;
        },
      });

      expect(() => cli.run([])).not.toThrow();
      expect(handlerCalled).toBeTrue();
    });

    it("throws UnknownSubcommandError for unknown subcommand when no args defined", () => {
      const sub = command({
        name: "sub",
        handler: () => {},
      });

      const cli = command({
        name: "cli",
        subcommands: [sub],
        handler: () => {},
      });

      expect(() => cli.run(["unknown"])).toThrow(UnknownSubcommandError);
    });

    it("falls through to handler for unknown positional when args are defined", () => {
      let receivedArg: string | undefined;

      const sub = command({
        name: "sub",
        handler: () => {},
      });

      const cli = command({
        name: "cli",
        args: [{ name: "name", type: "string", optional: true }] as const,
        subcommands: [sub],
        handler: ([name]) => {
          receivedArg = name;
        },
      });

      cli.run(["notasub"]);

      expect(receivedArg).toBe("notasub");
    });

    it("throws UnknownOptionError for unknown flags in handler mode", () => {
      const sub = command({
        name: "sub",
        handler: () => {},
      });

      const cli = command({
        name: "cli",
        subcommands: [sub],
        handler: () => {},
      });

      expect(() => cli.run(["--unknown"])).toThrow(UnknownOptionError);
    });
  });

  describe("help", () => {
    it("--help shows hybrid help with subcommands and args/options", () => {
      const stdoutSpy = spyOn(process.stdout, "write").mockImplementation(() => true);

      const sub = command({
        name: "sub",
        description: "A subcommand",
        handler: () => {},
      });

      const cli = command({
        name: "cli",
        description: "A hybrid CLI",
        args: [{ name: "name", type: "string", optional: true }] as const,
        options: {
          verbose: { type: "boolean", description: "Verbose output" },
        },
        subcommands: [sub],
        handler: () => {},
      });

      run(cli, ["--help"]);

      const output = stdoutSpy.mock.calls[0]?.[0] as string;
      expect(output).toContain("A hybrid CLI");
      expect(output).toContain("[command]");
      expect(output).toContain("Commands:");
      expect(output).toContain("sub");
      expect(output).toContain("A subcommand");
      expect(output).toContain("[name]");
      expect(output).toContain("--verbose");

      stdoutSpy.mockRestore();
    });
  });

  describe("async", () => {
    it("async handler works", async () => {
      let executed = false;

      const sub = command({
        name: "sub",
        handler: () => {},
      });

      const cli = command({
        name: "cli",
        subcommands: [sub],
        handler: async () => {
          await Promise.resolve();
          executed = true;
        },
      });

      await cli.run([]);

      expect(executed).toBeTrue();
    });
  });

  describe("isHybrid", () => {
    it("returns true for hybrid commands", () => {
      const sub = command({
        name: "sub",
        handler: () => {},
      });

      const cli = command({
        name: "cli",
        subcommands: [sub],
        handler: () => {},
      });

      expect(cli.isHybrid()).toBeTrue();
    });

    it("returns false for leaf commands", () => {
      const leaf = command({
        name: "leaf",
        handler: () => {},
      });

      expect(leaf.isHybrid()).toBeFalse();
    });

    it("returns false for parent commands", () => {
      const sub = command({
        name: "sub",
        handler: () => {},
      });

      const parent = command({
        name: "parent",
        subcommands: [sub],
      });

      expect(parent.isHybrid()).toBeFalse();
    });
  });
});
