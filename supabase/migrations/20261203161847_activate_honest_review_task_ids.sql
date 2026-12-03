-- #1302: activate together with the reviewed Honest Review catalog replacements.
-- Verified source: overlay PR 548, commit 19d10e0e3083138c8788692c8ddb145a9f7636ff.
-- This replaces the trusted manifest only. Existing rows are reconciled on reads/writes.
CREATE OR REPLACE FUNCTION private.progress_task_id_aliases()
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT $manifest$
{
  "schemaVersion": 1,
  "modes": {
    "regular": {
      "tasks": {
        "placeholder_honest_review": "6a764077161e4b45b101566e"
      },
      "objectives": {
        "placeholder_honest_review_obj01": {
          "id": "6a7640eeb85e5647f3dac115",
          "taskId": "6a764077161e4b45b101566e"
        },
        "placeholder_honest_review_obj02": {
          "id": "6a76410f25ea8c8932a05eed",
          "taskId": "6a764077161e4b45b101566e"
        },
        "placeholder_honest_review_obj03": {
          "id": "6a764120b9eb5ecab9aec9de",
          "taskId": "6a764077161e4b45b101566e"
        },
        "placeholder_honest_review_obj04": {
          "id": "6a859783f08a23e0f6b74c8d",
          "taskId": "6a764077161e4b45b101566e"
        },
        "placeholder_honest_review_obj05": {
          "id": "6ab4e58f00619535bdfb9623",
          "taskId": "6a764077161e4b45b101566e"
        }
      }
    },
    "pve": {
      "tasks": {},
      "objectives": {}
    },
    "pvp-season": {
      "tasks": {
        "placeholder_honest_review": "6a764077161e4b45b101566e"
      },
      "objectives": {
        "placeholder_honest_review_obj01": {
          "id": "6a7640eeb85e5647f3dac115",
          "taskId": "6a764077161e4b45b101566e"
        },
        "placeholder_honest_review_obj02": {
          "id": "6a76410f25ea8c8932a05eed",
          "taskId": "6a764077161e4b45b101566e"
        },
        "placeholder_honest_review_obj03": {
          "id": "6a764120b9eb5ecab9aec9de",
          "taskId": "6a764077161e4b45b101566e"
        },
        "placeholder_honest_review_obj04": {
          "id": "6a859783f08a23e0f6b74c8d",
          "taskId": "6a764077161e4b45b101566e"
        },
        "placeholder_honest_review_obj05": {
          "id": "6ab4e58f00619535bdfb9623",
          "taskId": "6a764077161e4b45b101566e"
        }
      }
    }
  }
}
$manifest$::jsonb;
$$;
