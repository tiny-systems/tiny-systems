// Voice input: Apple's speech recognizer, on this Mac when the language
// supports it, fed from the microphone. Text goes to Go as it's heard.
#import <Foundation/Foundation.h>
#import <AVFoundation/AVFoundation.h>
#import <Speech/Speech.h>

extern void goDictation(char *text, int final, char *err);

static AVAudioEngine *tsEngine;
static SFSpeechAudioBufferRecognitionRequest *tsRequest;
static SFSpeechRecognitionTask *tsTask;
static SFSpeechRecognizer *tsRecognizer;

static void tsSend(NSString *text, int final, NSString *err) {
	goDictation((char *)(text ?: @"").UTF8String, final, (char *)(err ?: @"").UTF8String);
}

static void tsTearDown(void) {
	if (tsEngine) {
		[tsEngine stop];
		[tsEngine.inputNode removeTapOnBus:0];
	}
	[tsRequest endAudio];
	tsEngine = nil;
	tsRequest = nil;
}

static void tsBegin(void) {
	if (!tsRecognizer) tsRecognizer = [[SFSpeechRecognizer alloc] init];
	if (!tsRecognizer || !tsRecognizer.isAvailable) {
		tsSend(nil, 1, @"Speech recognition isn't available for this Mac's language right now.");
		return;
	}
	tsRequest = [[SFSpeechAudioBufferRecognitionRequest alloc] init];
	tsRequest.shouldReportPartialResults = YES;
	if (tsRecognizer.supportsOnDeviceRecognition) tsRequest.requiresOnDeviceRecognition = YES;
	if (@available(macOS 13.0, *)) tsRequest.addsPunctuation = YES;

	tsEngine = [[AVAudioEngine alloc] init];
	AVAudioInputNode *input = tsEngine.inputNode;
	AVAudioFormat *format = [input outputFormatForBus:0];
	if (format.sampleRate == 0) {
		tsEngine = nil;
		tsSend(nil, 1, @"No microphone found.");
		return;
	}
	SFSpeechAudioBufferRecognitionRequest *req = tsRequest;
	[input installTapOnBus:0 bufferSize:1024 format:format block:^(AVAudioPCMBuffer *buf, AVAudioTime *when) {
		[req appendAudioPCMBuffer:buf];
	}];
	NSError *err = nil;
	[tsEngine prepare];
	if (![tsEngine startAndReturnError:&err]) {
		tsTearDown();
		tsSend(nil, 1, [NSString stringWithFormat:@"The microphone didn't start: %@", err.localizedDescription]);
		return;
	}
	tsTask = [tsRecognizer recognitionTaskWithRequest:tsRequest resultHandler:^(SFSpeechRecognitionResult *result, NSError *error) {
		if (result) {
			BOOL final = result.isFinal;
			tsSend(result.bestTranscription.formattedString, final, nil);
			if (final) dispatch_async(dispatch_get_main_queue(), ^{ tsTearDown(); tsTask = nil; });
			return;
		}
		if (error) {
			dispatch_async(dispatch_get_main_queue(), ^{ tsTearDown(); tsTask = nil; });
			// Stopping with nothing said ends with "no speech": not a failure.
			if (error.code == 1110 || error.code == 216 || error.code == 301) tsSend(nil, 1, nil);
			else tsSend(nil, 1, error.localizedDescription);
		}
	}];
}

// Start asks for the two permissions the first time, then listens.
void tsDictationStart(void) {
	dispatch_async(dispatch_get_main_queue(), ^{
		if (tsEngine) return;
		[SFSpeechRecognizer requestAuthorization:^(SFSpeechRecognizerAuthorizationStatus st) {
			if (st != SFSpeechRecognizerAuthorizationStatusAuthorized) {
				tsSend(nil, 1, @"denied:speech");
				return;
			}
			[AVCaptureDevice requestAccessForMediaType:AVMediaTypeAudio completionHandler:^(BOOL ok) {
				if (!ok) { tsSend(nil, 1, @"denied:mic"); return; }
				dispatch_async(dispatch_get_main_queue(), ^{ tsBegin(); });
			}];
		}];
	});
}

// Stop ends the audio; the recognizer then sends its final text.
void tsDictationStop(void) {
	dispatch_async(dispatch_get_main_queue(), ^{
		if (!tsEngine) return;
		[tsEngine stop];
		[tsEngine.inputNode removeTapOnBus:0];
		[tsRequest endAudio];
		tsEngine = nil;
	});
}
