import io
import json
from contextlib import ExitStack
from pathlib import Path
import tempfile
import threading
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from SmartSignLanguage import predict_sentence_words as app
from SmartSignLanguage.none_sentence_capture import NoneSentenceDecoder


class PresentationResultsTests(unittest.TestCase):
    def test_corrupted_stream_reconnects_and_discards_partial_sentence(self):
        with tempfile.TemporaryDirectory() as folder, ExitStack() as stack:
            first = Mock(serial=1, condition=threading.Condition())
            first.read_since.side_effect = [(1, [{'timestamp': 100}]),
                                           ValueError("Goi RAW5_100 sai dinh dang; goi=b'\\xff'")]
            second = Mock(serial=0, condition=threading.Condition())
            second.read_since.side_effect = [(1, [{'timestamp': 10}]), KeyboardInterrupt]
            first_gate, second_gate = Mock(), Mock()
            first_gate.push.return_value = {'event': 'start'}
            second_gate.push.return_value = dict(event='complete', start=10, end=100,
                                                 rows=[], votes=['NEED_HELP']*3+['NONE']*10)
            model = Mock(manifest={'classifier': 'ExtraTreesClassifier',
                                   'labels': ['BAN', 'CAM_ON', 'CHAO', 'KHOE', 'NONE', 'TOI']})
            for name, value in [('SequenceModel', model), ('SerialTransport', Mock()),
                                ('SampleStream', first), ('calibrate', {'flex_calibration': {}}),
                                ('collect_rest', {})]:
                stack.enter_context(patch.object(app, name, return_value=value))
            stack.enter_context(patch.object(app, '__file__', str(Path(folder)/'SmartSignLanguage/app.py')))
            factory = stack.enter_context(patch.object(app, 'NoneSequenceCapture', side_effect=[first_gate, second_gate]))
            recover = stack.enter_context(patch.object(app, 'reconnect_recognition',
                                                       return_value=(second, Mock(), {}, {}, None)))
            output = stack.enter_context(patch('sys.stdout', new_callable=io.StringIO))
            self.assertEqual(app.main(['--recalibrate', '--hide-windows']), 0)
            self.assertIn('DA NOI LAI', output.getvalue())
            self.assertEqual(output.getvalue().count('KẾT QUẢ: NEED HELP'), 1)
            self.assertEqual(factory.call_count, 2)
            recover.assert_called_once()
            first.close.assert_called_once()
            second.close.assert_called_once()
            log = next(Path(folder).rglob('trials.jsonl'))
            records = [json.loads(line) for line in log.read_text(encoding='utf-8').splitlines()]
            self.assertEqual([r['event'] for r in records if 'event' in r], ['connection_lost', 'reconnected'])
            self.assertEqual([r['words'] for r in records if 'words' in r], [['NEED_HELP']])

    def test_failed_reconnects_are_bounded_and_close_each_new_stream(self):
        args = SimpleNamespace(serial_port='COM3', speak=False, results_only=False)
        streams = [Mock(), Mock(), Mock()]
        for stream in streams:
            stream.check_ready.side_effect = ValueError('USB corrupt')
        with patch.object(app, 'SerialTransport'), patch.object(app, 'SampleStream', side_effect=streams), patch.object(app.time, 'sleep'), patch('builtins.print'):
            with self.assertRaisesRegex(ValueError, 'sau 3 lan'):
                app.reconnect_recognition(args, {})
        for stream in streams:
            stream.close.assert_called_once()

    def test_normal_entry_point_preserves_result_and_log_in_both_displays(self):
        for mode in ('normal', 'results-only', 'hide-windows'):
            quiet = mode == 'results-only'
            hide_windows = mode != 'normal'
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as folder, ExitStack() as stack:
                stream = Mock(serial=2, condition=threading.Condition())
                stream.read_since.side_effect = [(2, [{'timestamp': 0}, {'timestamp': 10}]), KeyboardInterrupt]
                model = Mock(manifest={'classifier': 'ExtraTreesClassifier',
                                       'labels': ['BAN', 'CAM_ON', 'CHAO', 'KHOE', 'NONE', 'TOI']})
                gate = Mock()
                gate.push.side_effect = [dict(event='start'),
                                        dict(event='complete', start=0, end=10, rows=[],
                                             votes=['TOI'] * 5 + ['AN'] * 5 + ['NONE'] * 10)]
                stack.enter_context(patch.object(app, '__file__', str(Path(folder)/'SmartSignLanguage/app.py')))
                stack.enter_context(patch.object(app, 'SequenceModel', return_value=model))
                stack.enter_context(patch.object(app, 'SerialTransport'))
                stack.enter_context(patch.object(app, 'SampleStream', return_value=stream))
                stack.enter_context(patch.object(app, 'calibrate', return_value={}))
                stack.enter_context(patch.object(app, 'collect_rest', return_value={}))
                factory = stack.enter_context(patch.object(app, 'NoneSequenceCapture', return_value=gate))
                output = stack.enter_context(patch('sys.stdout', new_callable=io.StringIO))
                args = ['--recalibrate'] + ([] if mode == 'normal' else ['--' + mode])
                self.assertEqual(app.main(args), 0)
                text = output.getvalue()
                self.assertIn('KẾT QUẢ: TÔI ĐANG ĂN', text)
                self.assertEqual('CỬA SỔ:' in text, not hide_windows)
                self.assertEqual('CHO KET THUC:' in text, False)
                self.assertEqual('XỬ LÝ:' in text, not quiet)
                self.assertEqual(factory.call_args.kwargs['verbose'], not hide_windows)
                log = next(Path(folder).rglob('trials.jsonl'))
                record = json.loads(log.read_text(encoding='utf-8'))
                self.assertEqual(record['words'], ['TOI', 'AN'])
                self.assertEqual(len(record['window_predictions']), 20)
                stream.close.assert_called_once()

    def test_quiet_none_decoder_still_requires_ten_none_windows(self):
        model = Mock()
        model.predict.return_value = 'NONE'
        decoder = NoneSentenceDecoder(model, {}, verbose=False)
        with patch('SmartSignLanguage.none_sentence_capture.recognition_quality'), patch('sys.stdout', new_callable=io.StringIO) as output:
            for i in range(374):
                decoder.push({'timestamp': i * 10})
            self.assertFalse(decoder.done)
            decoder.push({'timestamp': 3740})
            self.assertTrue(decoder.done)
            self.assertEqual(output.getvalue(), '')
