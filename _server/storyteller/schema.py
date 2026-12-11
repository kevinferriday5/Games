"""Checks Claude's structured replies before a game uses them.

A small subset of JSON Schema, the same dicts that go to Claude as a tool's input_schema:
  type (string, integer, number, boolean, array, object, null, or a list of them), enum, const,
  minLength, maxLength, pattern, minimum, maximum, minItems, maxItems, items, uniqueItems,
  properties, required, additionalProperties (false only).
errors(value, schema) gives a list of plain messages (empty = fine); ok(value, schema) is True/False.
"""
import re

_TYPES = {
    "string": lambda v: isinstance(v, str),
    "integer": lambda v: isinstance(v, int) and not isinstance(v, bool),
    "number": lambda v: isinstance(v, (int, float)) and not isinstance(v, bool),
    "boolean": lambda v: isinstance(v, bool),
    "array": lambda v: isinstance(v, list),
    "object": lambda v: isinstance(v, dict),
    "null": lambda v: v is None,
}


def errors(value, schema, where="reply", out=None, limit=20):
    out = [] if out is None else out
    if len(out) >= limit:
        return out
    t = schema.get("type")
    if t:
        ts = t if isinstance(t, list) else [t]
        if not any(_TYPES[x](value) for x in ts):
            out.append("%s should be %s" % (where, " or ".join(ts)))
            return out
    if "const" in schema and value != schema["const"]:
        out.append("%s should be %r" % (where, schema["const"]))
    if "enum" in schema and value not in schema["enum"]:
        out.append("%s should be one of %s" % (where, ", ".join(map(str, schema["enum"]))))
    if isinstance(value, str):
        if len(value) < schema.get("minLength", 0):
            out.append("%s is too short" % where)
        if "maxLength" in schema and len(value) > schema["maxLength"]:
            out.append("%s is too long" % where)
        if "pattern" in schema and not re.search(schema["pattern"], value):
            out.append("%s doesn't match %s" % (where, schema["pattern"]))
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if "minimum" in schema and value < schema["minimum"]:
            out.append("%s is below %s" % (where, schema["minimum"]))
        if "maximum" in schema and value > schema["maximum"]:
            out.append("%s is above %s" % (where, schema["maximum"]))
    if isinstance(value, list):
        if len(value) < schema.get("minItems", 0):
            out.append("%s has too few items (%d, needs %d)" % (where, len(value), schema["minItems"]))
        if "maxItems" in schema and len(value) > schema["maxItems"]:
            out.append("%s has too many items (%d, at most %d)" % (where, len(value), schema["maxItems"]))
        if schema.get("uniqueItems"):
            seen = set()
            for v in value:
                k = repr(v)
                if k in seen:
                    out.append("%s has repeats" % where)
                    break
                seen.add(k)
        if "items" in schema:
            for i, v in enumerate(value):
                errors(v, schema["items"], "%s[%d]" % (where, i), out, limit)
    if isinstance(value, dict):
        props = schema.get("properties", {})
        for k in schema.get("required", []):
            if k not in value:
                out.append("%s.%s is missing" % (where, k))
        if schema.get("additionalProperties") is False:
            for k in value:
                if k not in props:
                    out.append("%s.%s is not allowed" % (where, k))
        for k, sub in props.items():
            if k in value:
                errors(value[k], sub, "%s.%s" % (where, k), out, limit)
    return out


def ok(value, schema):
    return not errors(value, schema)
