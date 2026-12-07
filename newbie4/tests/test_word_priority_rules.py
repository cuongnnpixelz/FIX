import unittest
from SmartSignLanguage.predict_sentence_words import filter_window_predictions, format_sentence


class PriorityRulesTests(unittest.TestCase):
    def test_english_u7_label_thresholds(self):
        for label, text, minimum in [('CAN_I_HELP_YOU', 'CAN I HELP YOU?', 4), ('NEED_HELP', 'NEED HELP', 3)]:
            self.check([(label, minimum - 1)], [])
            self.check([(label, minimum)], [label])
            self.check([(label, minimum - 1), ('NONE', 9), (label, 1)], [])
            self.assertEqual(format_sentence([label]), text)

    def test_need_help_three_then_weak_eat(self):
        self.check([('NEED_HELP', 3), ('AN', 2)], ['NEED_HELP'])

    def test_exact_eat_wonderful_confusion(self):
        self.check([('AN', 5), ('TUYET_VOI', 3), ('O_DAU', 1), ('BUON_BA', 3)], ['TUYET_VOI'])
        self.check([('TOI', 5), ('AN', 5), ('TUYET_VOI', 3), ('O_DAU', 1),
                    ('BUON_BA', 3), ('CAM_ON', 3)], ['TOI', 'TUYET_VOI', 'CAM_ON'])

    def test_three_window_wonderful_is_accepted(self):
        self.check([('TUYET_VOI', 3)], ['TUYET_VOI'])
        self.check([('AN', 5)], ['AN'])

    def check(self, runs, expected):
        votes = [word for word, count in runs for _ in range(count)]
        words, raw = filter_window_predictions(votes, 5)
        self.assertEqual(words, expected)
        self.assertEqual(raw, [list(r) for r in runs])

    def test_requested_health_example(self):
        self.check([('DI_DAU', 4), ('KHOE', 2), ('CHAO', 5)], ['KHOE'])

    def test_surrounding_words_remain(self):
        self.check([('TOI', 5), ('DI_DAU', 4), ('KHOE', 2), ('CHAO', 5),
                    ('CAM_ON', 3)], ['TOI', 'KHOE', 'CAM_ON'])

    def test_wonderful_priority(self):
        self.check([('TUYET_VOI', 4), ('BUON_BA', 9)], ['TUYET_VOI'])

    def test_weak_intervening_word_does_not_block_priority(self):
        self.check([('TUYET_VOI', 4), ('O_DAU', 1), ('BUON_BA', 9)], ['TUYET_VOI'])

    def test_where_priority_requires_supported_where(self):
        self.check([('DI_DAU', 4), ('O_DAU', 4)], ['O_DAU'])
        self.check([('DI_DAU', 4), ('O_DAU', 1)], ['DI_DAU'])
        self.check([('DI_DAU', 4), ('NONE', 1), ('O_DAU', 4)], ['O_DAU'])

    def test_reported_short_none_example(self):
        self.check([('BAN', 10), ('DI_DAU', 4), ('NONE', 2), ('O_DAU', 5)], ['BAN', 'O_DAU'])
        self.check([('DI_DAU', 4), ('NONE', 10), ('O_DAU', 5)], ['DI_DAU', 'O_DAU'])
        self.check([('DI_DAU', 4), ('NONE', 2), ('O_DAU', 1)], ['DI_DAU'])

    def test_eat_like_priority(self):
        self.check([('AN', 5), ('THICH', 5)], ['THICH'])
        self.check([('TOI', 5), ('AN', 5), ('NONE', 2), ('O_DAU', 1), ('THICH', 5)], ['TOI', 'THICH'])
        self.check([('AN', 5), ('THICH', 4)], ['AN'])
        self.check([('AN', 5), ('NONE', 10), ('THICH', 5)], ['AN', 'THICH'])
        self.check([('AN', 5), ('BAN', 5), ('THICH', 5)], ['AN', 'BAN', 'THICH'])

    def test_supported_intervening_word_remains(self):
        self.check([('TUYET_VOI', 4), ('O_DAU', 4), ('BUON_BA', 9)],
                   ['TUYET_VOI', 'O_DAU', 'BUON_BA'])

    def test_none_boundary_and_unrelated_words_are_not_bridged(self):
        self.check([('TUYET_VOI', 4), ('NONE', 2), ('BUON_BA', 5)], ['TUYET_VOI'])
        self.check([('TUYET_VOI', 4), ('NONE', 10), ('BUON_BA', 5)], ['TUYET_VOI', 'BUON_BA'])
        self.check([('DI_DAU', 4), ('NONE', 1), ('KHOE', 2), ('CHAO', 5)], ['KHOE'])

    def test_short_none_does_not_change_any_priority_rule(self):
        for gap in range(1, 10):
            self.check([('BAN', 10), ('DI_DAU', 4), ('NONE', gap), ('O_DAU', 3)], ['BAN', 'O_DAU'])
            self.check([('TUYET_VOI', 3), ('NONE', gap), ('BUON_BA', 5)], ['TUYET_VOI'])
            self.check([('AN', 5), ('NONE', gap), ('THICH', 5)], ['THICH'])
            self.check([('DI_DAU', 4), ('NONE', gap), ('KHOE', 2), ('NONE', gap), ('CHAO', 5)], ['KHOE'])

    def test_requested_sentence_rendering(self):
        self.assertEqual(format_sentence(['BAN', 'DI_DAU']), 'BẠN ĐI ĐÂU VẬY')
        self.assertEqual(format_sentence(['BAN', 'TUYET_VOI']), 'BẠN THẬT TUYỆT VỜI')

    def test_individual_labels_remain(self):
        for word in ('DI_DAU', 'KHOE', 'CHAO', 'TUYET_VOI', 'BUON_BA'):
            self.check([(word, 5)], [word])
