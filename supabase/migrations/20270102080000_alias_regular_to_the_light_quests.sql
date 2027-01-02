-- Regular now serves To the Light under the real IDs. Match tarkov-data-overlay
-- 4bea0b1c7daf547bc2f71b0aefd9eaa27ea568e7 before publishing its catalog.
-- Keep these aliases permanently, even if the catalog rolls back. No backfill.
CREATE OR REPLACE FUNCTION private.progress_task_id_aliases()
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT $manifest$
{
  "schemaVersion": 1,
  "modes": {
    "regular": {
      "tasks": {
        "placeholder_honest_review": "6a764077161e4b45b101566e",
        "placeholder_to_the_light_trust_but_verify": "6a880acc9216d0f5aa078305",
        "placeholder_to_the_light_false_call": "6a880f5d9438980c42076efe",
        "placeholder_to_the_light_someone_called": "6a88270efbd24b6243010e6d",
        "placeholder_to_the_light_clip_their_wings": "6a8814d20d25ca7b2908e13e",
        "placeholder_to_the_light_fallen_bird": "6a884d69d35a46046d0e808a",
        "placeholder_to_the_light_dangerous_ambitions": "6a8819620d25ca7b2908e14d",
        "placeholder_to_the_light_bite_the_dust": "6a881bcf20dba6e9d70597a3",
        "placeholder_to_the_light_a_time_to_throw_stones": "6a8820cb1f2b560baf0408a1",
        "placeholder_to_the_light_a_time_to_gather_stones": "6a8852bc184783d23e047902",
        "placeholder_to_the_light_the_other_side": "6a88255e8636c03a2d09ba37"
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
        "placeholder_to_the_light_trust_but_verify_obj01": {
          "id": "6a880bd44001082437c05d53",
          "taskId": "6a880acc9216d0f5aa078305"
        },
        "placeholder_to_the_light_trust_but_verify_obj02": {
          "id": "6a880c1633a2b62af22085cf",
          "taskId": "6a880acc9216d0f5aa078305"
        },
        "placeholder_to_the_light_false_call_obj01": {
          "id": "6a88103d0ee84846e1e5082e",
          "taskId": "6a880f5d9438980c42076efe"
        },
        "placeholder_to_the_light_false_call_obj02": {
          "id": "6a88104524e9ca5fd7e49390",
          "taskId": "6a880f5d9438980c42076efe"
        },
        "placeholder_to_the_light_false_call_obj03": {
          "id": "6a8811ef8bf6d40f4d233b16",
          "taskId": "6a880f5d9438980c42076efe"
        },
        "placeholder_to_the_light_false_call_obj04": {
          "id": "6a884c7b2b8b030e6ab462b8",
          "taskId": "6a880f5d9438980c42076efe"
        },
        "placeholder_to_the_light_someone_called_obj01": {
          "id": "6a8d558fab6e67b504260eb7",
          "taskId": "6a88270efbd24b6243010e6d"
        },
        "placeholder_to_the_light_clip_their_wings_obj01": {
          "id": "6a88159cbdede7eda07cc034",
          "taskId": "6a8814d20d25ca7b2908e13e"
        },
        "placeholder_to_the_light_clip_their_wings_obj02": {
          "id": "6a88198560482e63f34d17de",
          "taskId": "6a8814d20d25ca7b2908e13e"
        },
        "placeholder_to_the_light_clip_their_wings_obj03": {
          "id": "6a882dd21d79b3fd476e84ee",
          "taskId": "6a8814d20d25ca7b2908e13e"
        },
        "placeholder_to_the_light_clip_their_wings_obj04": {
          "id": "6a882f2172a90c8a1ce5a88c",
          "taskId": "6a8814d20d25ca7b2908e13e"
        },
        "placeholder_to_the_light_clip_their_wings_obj05": {
          "id": "6a882f6114e73e55ffe7d539",
          "taskId": "6a8814d20d25ca7b2908e13e"
        },
        "placeholder_to_the_light_clip_their_wings_obj06": {
          "id": "6a885119e48c1d77ffbc248d",
          "taskId": "6a8814d20d25ca7b2908e13e"
        },
        "placeholder_to_the_light_fallen_bird_obj01": {
          "id": "6a8d55b31114675d5bc5b78a",
          "taskId": "6a884d69d35a46046d0e808a"
        },
        "placeholder_to_the_light_dangerous_ambitions_obj01": {
          "id": "6a881ca757d0f3664a38b173",
          "taskId": "6a8819620d25ca7b2908e14d"
        },
        "placeholder_to_the_light_bite_the_dust_obj01": {
          "id": "6a881cff1a7c88e19404feef",
          "taskId": "6a881bcf20dba6e9d70597a3"
        },
        "placeholder_to_the_light_a_time_to_throw_stones_obj01": {
          "id": "6a882169d4e88560a8d502c4",
          "taskId": "6a8820cb1f2b560baf0408a1"
        },
        "placeholder_to_the_light_a_time_to_gather_stones_obj01": {
          "id": "6a8855a0d3d692d4e7cdc228",
          "taskId": "6a8852bc184783d23e047902"
        },
        "placeholder_to_the_light_the_other_side_obj01": {
          "id": "6a882691ba99684bb7ee794f",
          "taskId": "6a88255e8636c03a2d09ba37"
        },
        "placeholder_to_the_light_the_other_side_obj02": {
          "id": "6a8826a6bf5264603897739a",
          "taskId": "6a88255e8636c03a2d09ba37"
        },
        "placeholder_to_the_light_the_other_side_obj03": {
          "id": "6a8826b7496918fb7c186c54",
          "taskId": "6a88255e8636c03a2d09ba37"
        }
      }
    },
    "pve": {
      "tasks": {
        "placeholder_honest_review": "6a764077161e4b45b101566e",
        "placeholder_i_m_something_of_a_btr_myself": "6a76457a80a94c0cbf0b07ae",
        "placeholder_pay_the_fare": "6a8b8266f47489e5720a63b7",
        "placeholder_to_the_light_trust_but_verify": "6a880acc9216d0f5aa078305",
        "placeholder_to_the_light_false_call": "6a880f5d9438980c42076efe",
        "placeholder_to_the_light_someone_called": "6a88270efbd24b6243010e6d",
        "placeholder_to_the_light_clip_their_wings": "6a8814d20d25ca7b2908e13e",
        "placeholder_to_the_light_fallen_bird": "6a884d69d35a46046d0e808a",
        "placeholder_to_the_light_dangerous_ambitions": "6a8819620d25ca7b2908e14d",
        "placeholder_to_the_light_bite_the_dust": "6a881bcf20dba6e9d70597a3",
        "placeholder_to_the_light_a_time_to_throw_stones": "6a8820cb1f2b560baf0408a1",
        "placeholder_to_the_light_a_time_to_gather_stones": "6a8852bc184783d23e047902",
        "placeholder_to_the_light_the_other_side": "6a88255e8636c03a2d09ba37"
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
        },
        "placeholder_to_the_light_trust_but_verify_obj01": {
          "id": "6a880bd44001082437c05d53",
          "taskId": "6a880acc9216d0f5aa078305"
        },
        "placeholder_to_the_light_trust_but_verify_obj02": {
          "id": "6a880c1633a2b62af22085cf",
          "taskId": "6a880acc9216d0f5aa078305"
        },
        "placeholder_to_the_light_false_call_obj01": {
          "id": "6a88103d0ee84846e1e5082e",
          "taskId": "6a880f5d9438980c42076efe"
        },
        "placeholder_to_the_light_false_call_obj02": {
          "id": "6a88104524e9ca5fd7e49390",
          "taskId": "6a880f5d9438980c42076efe"
        },
        "placeholder_to_the_light_false_call_obj03": {
          "id": "6a8811ef8bf6d40f4d233b16",
          "taskId": "6a880f5d9438980c42076efe"
        },
        "placeholder_to_the_light_false_call_obj04": {
          "id": "6a884c7b2b8b030e6ab462b8",
          "taskId": "6a880f5d9438980c42076efe"
        },
        "placeholder_to_the_light_someone_called_obj01": {
          "id": "6a8d558fab6e67b504260eb7",
          "taskId": "6a88270efbd24b6243010e6d"
        },
        "placeholder_to_the_light_clip_their_wings_obj01": {
          "id": "6a88159cbdede7eda07cc034",
          "taskId": "6a8814d20d25ca7b2908e13e"
        },
        "placeholder_to_the_light_clip_their_wings_obj02": {
          "id": "6a88198560482e63f34d17de",
          "taskId": "6a8814d20d25ca7b2908e13e"
        },
        "placeholder_to_the_light_clip_their_wings_obj03": {
          "id": "6a882dd21d79b3fd476e84ee",
          "taskId": "6a8814d20d25ca7b2908e13e"
        },
        "placeholder_to_the_light_clip_their_wings_obj04": {
          "id": "6a882f2172a90c8a1ce5a88c",
          "taskId": "6a8814d20d25ca7b2908e13e"
        },
        "placeholder_to_the_light_clip_their_wings_obj05": {
          "id": "6a882f6114e73e55ffe7d539",
          "taskId": "6a8814d20d25ca7b2908e13e"
        },
        "placeholder_to_the_light_clip_their_wings_obj06": {
          "id": "6a885119e48c1d77ffbc248d",
          "taskId": "6a8814d20d25ca7b2908e13e"
        },
        "placeholder_to_the_light_fallen_bird_obj01": {
          "id": "6a8d55b31114675d5bc5b78a",
          "taskId": "6a884d69d35a46046d0e808a"
        },
        "placeholder_to_the_light_dangerous_ambitions_obj01": {
          "id": "6a881ca757d0f3664a38b173",
          "taskId": "6a8819620d25ca7b2908e14d"
        },
        "placeholder_to_the_light_bite_the_dust_obj01": {
          "id": "6a881cff1a7c88e19404feef",
          "taskId": "6a881bcf20dba6e9d70597a3"
        },
        "placeholder_to_the_light_a_time_to_throw_stones_obj01": {
          "id": "6a882169d4e88560a8d502c4",
          "taskId": "6a8820cb1f2b560baf0408a1"
        },
        "placeholder_to_the_light_a_time_to_gather_stones_obj01": {
          "id": "6a8855a0d3d692d4e7cdc228",
          "taskId": "6a8852bc184783d23e047902"
        },
        "placeholder_to_the_light_the_other_side_obj01": {
          "id": "6a882691ba99684bb7ee794f",
          "taskId": "6a88255e8636c03a2d09ba37"
        },
        "placeholder_to_the_light_the_other_side_obj02": {
          "id": "6a8826a6bf5264603897739a",
          "taskId": "6a88255e8636c03a2d09ba37"
        },
        "placeholder_to_the_light_the_other_side_obj03": {
          "id": "6a8826b7496918fb7c186c54",
          "taskId": "6a88255e8636c03a2d09ba37"
        }
      }
    },
    "pvp-season": {
      "tasks": {
        "placeholder_honest_review": "6a764077161e4b45b101566e",
        "placeholder_to_the_light_trust_but_verify": "6a880acc9216d0f5aa078305",
        "placeholder_to_the_light_false_call": "6a880f5d9438980c42076efe",
        "placeholder_to_the_light_someone_called": "6a88270efbd24b6243010e6d",
        "placeholder_to_the_light_clip_their_wings": "6a8814d20d25ca7b2908e13e",
        "placeholder_to_the_light_fallen_bird": "6a884d69d35a46046d0e808a",
        "placeholder_to_the_light_dangerous_ambitions": "6a8819620d25ca7b2908e14d",
        "placeholder_to_the_light_bite_the_dust": "6a881bcf20dba6e9d70597a3",
        "placeholder_to_the_light_a_time_to_throw_stones": "6a8820cb1f2b560baf0408a1",
        "placeholder_to_the_light_a_time_to_gather_stones": "6a8852bc184783d23e047902",
        "placeholder_to_the_light_the_other_side": "6a88255e8636c03a2d09ba37"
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
        "placeholder_to_the_light_trust_but_verify_obj01": {
          "id": "6a880bd44001082437c05d53",
          "taskId": "6a880acc9216d0f5aa078305"
        },
        "placeholder_to_the_light_trust_but_verify_obj02": {
          "id": "6a880c1633a2b62af22085cf",
          "taskId": "6a880acc9216d0f5aa078305"
        },
        "placeholder_to_the_light_false_call_obj01": {
          "id": "6a88103d0ee84846e1e5082e",
          "taskId": "6a880f5d9438980c42076efe"
        },
        "placeholder_to_the_light_false_call_obj02": {
          "id": "6a88104524e9ca5fd7e49390",
          "taskId": "6a880f5d9438980c42076efe"
        },
        "placeholder_to_the_light_false_call_obj03": {
          "id": "6a8811ef8bf6d40f4d233b16",
          "taskId": "6a880f5d9438980c42076efe"
        },
        "placeholder_to_the_light_false_call_obj04": {
          "id": "6a884c7b2b8b030e6ab462b8",
          "taskId": "6a880f5d9438980c42076efe"
        },
        "placeholder_to_the_light_someone_called_obj01": {
          "id": "6a8d558fab6e67b504260eb7",
          "taskId": "6a88270efbd24b6243010e6d"
        },
        "placeholder_to_the_light_clip_their_wings_obj01": {
          "id": "6a88159cbdede7eda07cc034",
          "taskId": "6a8814d20d25ca7b2908e13e"
        },
        "placeholder_to_the_light_clip_their_wings_obj02": {
          "id": "6a88198560482e63f34d17de",
          "taskId": "6a8814d20d25ca7b2908e13e"
        },
        "placeholder_to_the_light_clip_their_wings_obj03": {
          "id": "6a882dd21d79b3fd476e84ee",
          "taskId": "6a8814d20d25ca7b2908e13e"
        },
        "placeholder_to_the_light_clip_their_wings_obj04": {
          "id": "6a882f2172a90c8a1ce5a88c",
          "taskId": "6a8814d20d25ca7b2908e13e"
        },
        "placeholder_to_the_light_clip_their_wings_obj05": {
          "id": "6a882f6114e73e55ffe7d539",
          "taskId": "6a8814d20d25ca7b2908e13e"
        },
        "placeholder_to_the_light_clip_their_wings_obj06": {
          "id": "6a885119e48c1d77ffbc248d",
          "taskId": "6a8814d20d25ca7b2908e13e"
        },
        "placeholder_to_the_light_fallen_bird_obj01": {
          "id": "6a8d55b31114675d5bc5b78a",
          "taskId": "6a884d69d35a46046d0e808a"
        },
        "placeholder_to_the_light_dangerous_ambitions_obj01": {
          "id": "6a881ca757d0f3664a38b173",
          "taskId": "6a8819620d25ca7b2908e14d"
        },
        "placeholder_to_the_light_bite_the_dust_obj01": {
          "id": "6a881cff1a7c88e19404feef",
          "taskId": "6a881bcf20dba6e9d70597a3"
        },
        "placeholder_to_the_light_a_time_to_throw_stones_obj01": {
          "id": "6a882169d4e88560a8d502c4",
          "taskId": "6a8820cb1f2b560baf0408a1"
        },
        "placeholder_to_the_light_a_time_to_gather_stones_obj01": {
          "id": "6a8855a0d3d692d4e7cdc228",
          "taskId": "6a8852bc184783d23e047902"
        },
        "placeholder_to_the_light_the_other_side_obj01": {
          "id": "6a882691ba99684bb7ee794f",
          "taskId": "6a88255e8636c03a2d09ba37"
        },
        "placeholder_to_the_light_the_other_side_obj02": {
          "id": "6a8826a6bf5264603897739a",
          "taskId": "6a88255e8636c03a2d09ba37"
        },
        "placeholder_to_the_light_the_other_side_obj03": {
          "id": "6a8826b7496918fb7c186c54",
          "taskId": "6a88255e8636c03a2d09ba37"
        }
      }
    }
  }
}
$manifest$::jsonb;
$$;
