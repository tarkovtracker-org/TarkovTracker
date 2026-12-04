-- Activate the verified PvE quest and objective identity pairs for the coordinated catalog cutover.
-- The trusted manifest changes only. Existing progress is reconciled on reads and writes.
-- The unmatched BTR report-back objective intentionally has no alias.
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
      "tasks": {
        "placeholder_honest_review": "6a764077161e4b45b101566e",
        "placeholder_i_m_something_of_a_btr_myself": "6a76457a80a94c0cbf0b07ae",
        "placeholder_pay_the_fare": "6a8b8266f47489e5720a63b7"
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
        },
        "placeholder_i_m_something_of_a_btr_myself_obj01": {
          "id": "6a76457a80a94c0cbf0b07b4",
          "taskId": "6a76457a80a94c0cbf0b07ae"
        },
        "placeholder_pay_the_fare_obj01": {
          "id": "6a8b85fd472a1ffa20ebc8ad",
          "taskId": "6a8b8266f47489e5720a63b7"
        },
        "placeholder_pay_the_fare_obj02": {
          "id": "6a8b86196df2936915f4992e",
          "taskId": "6a8b8266f47489e5720a63b7"
        },
        "placeholder_pay_the_fare_obj03": {
          "id": "6a8b86294804952e81f08998",
          "taskId": "6a8b8266f47489e5720a63b7"
        },
        "placeholder_pay_the_fare_obj04": {
          "id": "6a8b8645c56d6577d750b694",
          "taskId": "6a8b8266f47489e5720a63b7"
        },
        "placeholder_pay_the_fare_obj05": {
          "id": "6a8b868a95645f8bdf3cb6dc",
          "taskId": "6a8b8266f47489e5720a63b7"
        },
        "placeholder_pay_the_fare_obj06": {
          "id": "6a8b86a07a27f565f8332f4d",
          "taskId": "6a8b8266f47489e5720a63b7"
        }
      }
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
