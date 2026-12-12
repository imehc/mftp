#import <AppKit/AppKit.h>
#import <Foundation/Foundation.h>
#import <MediaPlayer/MediaPlayer.h>

typedef void (*MftpMusicCommandCallback)(int32_t kind, double value);

// Event kinds shared with src-tauri/src/adapters/music/os_controls.rs.
enum {
    MFTP_MUSIC_CMD_PLAY = 1,
    MFTP_MUSIC_CMD_PAUSE = 2,
    MFTP_MUSIC_CMD_TOGGLE = 3,
    MFTP_MUSIC_CMD_NEXT = 4,
    MFTP_MUSIC_CMD_PREVIOUS = 5,
    MFTP_MUSIC_CMD_STOP = 6,
    MFTP_MUSIC_CMD_SEEK = 7,
};

@interface MftpNowPlayingBridge : NSObject
@property (nonatomic, assign) MftpMusicCommandCallback callback;
@property (nonatomic, strong) NSMutableArray<NSArray *> *targets;
@property (nonatomic, copy) NSString *title;
@property (nonatomic, copy) NSString *artist;
@property (nonatomic, assign) double duration;
@property (nonatomic, assign) double position;
@property (nonatomic, assign) BOOL playing;
@property (nonatomic, assign) BOOL active;
@property (nonatomic, assign) BOOL canPrevious;
@property (nonatomic, assign) BOOL canNext;
@property (nonatomic, assign) NSUInteger queueIndex;
@property (nonatomic, assign) NSUInteger queueCount;
@property (nonatomic, copy) NSString *coverPath;
@property (nonatomic, strong) MPMediaItemArtwork *artwork;
@end

@implementation MftpNowPlayingBridge

+ (instancetype)shared {
    static MftpNowPlayingBridge *instance = nil;
    static dispatch_once_t onceToken;
    dispatch_once(&onceToken, ^{
        instance = [[MftpNowPlayingBridge alloc] init];
        instance.targets = [NSMutableArray array];
        instance.canPrevious = YES;
        instance.canNext = YES;
    });
    return instance;
}

- (void)registerCommand:(MPRemoteCommand *)command
                enabled:(BOOL)enabled
                   kind:(int32_t)kind {
    __weak typeof(self) weakSelf = self;
    id token = [command addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
        (void)event;
        MftpMusicCommandCallback cb = weakSelf.callback;
        if (cb != NULL) {
            cb(kind, 0.0);
        }
        return MPRemoteCommandHandlerStatusSuccess;
    }];
    command.enabled = enabled;
    if (token != nil) {
        [self.targets addObject:@[command, token]];
    }
}

- (void)attachWithCallback:(MftpMusicCommandCallback)cb {
    [self detach];
    self.callback = cb;
    MPRemoteCommandCenter *center = [MPRemoteCommandCenter sharedCommandCenter];

    // Disable skip-interval commands so Control Center shows Previous/Next track buttons.
    center.skipBackwardCommand.enabled = NO;
    center.skipForwardCommand.enabled = NO;

    [self registerCommand:center.playCommand enabled:YES kind:MFTP_MUSIC_CMD_PLAY];
    [self registerCommand:center.pauseCommand enabled:YES kind:MFTP_MUSIC_CMD_PAUSE];
    [self registerCommand:center.togglePlayPauseCommand enabled:YES kind:MFTP_MUSIC_CMD_TOGGLE];
    [self registerCommand:center.stopCommand enabled:YES kind:MFTP_MUSIC_CMD_STOP];
    [self registerCommand:center.previousTrackCommand enabled:self.canPrevious kind:MFTP_MUSIC_CMD_PREVIOUS];
    [self registerCommand:center.nextTrackCommand enabled:self.canNext kind:MFTP_MUSIC_CMD_NEXT];

    __weak typeof(self) weakSelf = self;
    MPRemoteCommand *seekCmd = center.changePlaybackPositionCommand;
    id seekToken = [seekCmd addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
        if (![event isKindOfClass:[MPChangePlaybackPositionCommandEvent class]]) {
            return MPRemoteCommandHandlerStatusCommandFailed;
        }
        MPChangePlaybackPositionCommandEvent *posEvent = (MPChangePlaybackPositionCommandEvent *)event;
        MftpMusicCommandCallback callback = weakSelf.callback;
        if (callback != NULL) {
            callback(MFTP_MUSIC_CMD_SEEK, posEvent.positionTime);
        }
        return MPRemoteCommandHandlerStatusSuccess;
    }];
    seekCmd.enabled = YES;
    if (seekToken != nil) {
        [self.targets addObject:@[seekCmd, seekToken]];
    }
}

- (void)detach {
    self.callback = NULL;
    for (NSArray *pair in self.targets) {
        if (pair.count == 2) {
            MPRemoteCommand *cmd = pair[0];
            id token = pair[1];
            [cmd removeTarget:token];
            cmd.enabled = NO;
        }
    }
    [self.targets removeAllObjects];
    self.active = NO;
    self.coverPath = nil;
    self.artwork = nil;
    MPNowPlayingInfoCenter *infoCenter = [MPNowPlayingInfoCenter defaultCenter];
    infoCenter.playbackState = MPNowPlayingPlaybackStateStopped;
    infoCenter.nowPlayingInfo = nil;
}

- (void)applyCommandCapabilities {
    if (self.callback == NULL) {
        return;
    }
    MPRemoteCommandCenter *center = [MPRemoteCommandCenter sharedCommandCenter];
    center.skipBackwardCommand.enabled = NO;
    center.skipForwardCommand.enabled = NO;
    center.playCommand.enabled = YES;
    center.pauseCommand.enabled = YES;
    center.togglePlayPauseCommand.enabled = YES;
    center.stopCommand.enabled = YES;
    center.changePlaybackPositionCommand.enabled = self.duration > 0.0;
    center.previousTrackCommand.enabled = self.canPrevious;
    center.nextTrackCommand.enabled = self.canNext;
}

- (void)publishNowPlaying {
    [self applyCommandCapabilities];
    MPNowPlayingInfoCenter *infoCenter = [MPNowPlayingInfoCenter defaultCenter];
    if (!self.active) {
        infoCenter.playbackState = MPNowPlayingPlaybackStateStopped;
        infoCenter.nowPlayingInfo = nil;
        return;
    }

    NSMutableDictionary<NSString *, id> *info = [NSMutableDictionary dictionary];
    if (self.title.length > 0) {
        info[MPMediaItemPropertyTitle] = self.title;
    }
    if (self.artist.length > 0) {
        info[MPMediaItemPropertyArtist] = self.artist;
    }
    if (isfinite(self.duration) && self.duration > 0.0) {
        info[MPMediaItemPropertyPlaybackDuration] = @(self.duration);
    }
    double elapsed = (isfinite(self.position) && self.position > 0.0) ? self.position : 0.0;
    info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = @(elapsed);
    info[MPNowPlayingInfoPropertyDefaultPlaybackRate] = @(1.0);
    info[MPNowPlayingInfoPropertyPlaybackRate] = @(self.playing ? 1.0 : 0.0);
    info[MPNowPlayingInfoPropertyMediaType] = @(MPNowPlayingInfoMediaTypeAudio);
    if (self.queueCount > 0) {
        info[MPNowPlayingInfoPropertyPlaybackQueueCount] = @(self.queueCount);
        info[MPNowPlayingInfoPropertyPlaybackQueueIndex] = @(self.queueIndex);
    }
    if (self.artwork != nil) {
        info[MPMediaItemPropertyArtwork] = self.artwork;
    }

    infoCenter.nowPlayingInfo = info;
    infoCenter.playbackState = self.playing
        ? MPNowPlayingPlaybackStatePlaying
        : MPNowPlayingPlaybackStatePaused;
}

@end

static NSString *mftp_copy_nsstring(const char *raw) {
    if (raw == NULL) {
        return nil;
    }
    return [NSString stringWithUTF8String:raw];
}

void mftp_music_now_playing_attach(MftpMusicCommandCallback callback) {
    dispatch_async(dispatch_get_main_queue(), ^{
        [[MftpNowPlayingBridge shared] attachWithCallback:callback];
    });
}

void mftp_music_now_playing_detach(void) {
    dispatch_async(dispatch_get_main_queue(), ^{
        [[MftpNowPlayingBridge shared] detach];
    });
}

void mftp_music_now_playing_set_metadata(
    const char *title_utf8,
    const char *artist_utf8,
    double duration,
    bool playing,
    double position,
    const char *cover_path_utf8
) {
    NSString *title = mftp_copy_nsstring(title_utf8);
    NSString *artist = mftp_copy_nsstring(artist_utf8);
    NSString *coverPath = mftp_copy_nsstring(cover_path_utf8);
    dispatch_async(dispatch_get_main_queue(), ^{
        MftpNowPlayingBridge *bridge = [MftpNowPlayingBridge shared];
        bridge.active = YES;
        bridge.title = title;
        bridge.artist = artist;
        bridge.duration = duration;
        bridge.playing = playing ? YES : NO;
        bridge.position = position;
        if (coverPath.length == 0) {
            bridge.coverPath = nil;
            bridge.artwork = nil;
        } else if (![coverPath isEqualToString:bridge.coverPath]) {
            NSImage *image = [[NSImage alloc] initWithContentsOfFile:coverPath];
            if (image != nil && image.size.width > 0 && image.size.height > 0) {
                bridge.coverPath = coverPath;
                bridge.artwork = [[MPMediaItemArtwork alloc]
                    initWithBoundsSize:image.size
                        requestHandler:^NSImage * _Nonnull(CGSize size) {
                            (void)size;
                            return image;
                        }];
            } else {
                bridge.coverPath = nil;
                bridge.artwork = nil;
            }
        }
        [bridge publishNowPlaying];
    });
}

void mftp_music_now_playing_set_playback(bool playing, double position) {
    dispatch_async(dispatch_get_main_queue(), ^{
        MftpNowPlayingBridge *bridge = [MftpNowPlayingBridge shared];
        if (!bridge.active) {
            return;
        }
        bridge.playing = playing ? YES : NO;
        bridge.position = position;
        [bridge publishNowPlaying];
    });
}

void mftp_music_now_playing_set_stopped(void) {
    dispatch_async(dispatch_get_main_queue(), ^{
        MftpNowPlayingBridge *bridge = [MftpNowPlayingBridge shared];
        bridge.active = NO;
        bridge.playing = NO;
        [bridge publishNowPlaying];
    });
}

void mftp_music_now_playing_set_capabilities(
    bool can_previous,
    bool can_next,
    uint32_t queue_index,
    uint32_t queue_count
) {
    dispatch_async(dispatch_get_main_queue(), ^{
        MftpNowPlayingBridge *bridge = [MftpNowPlayingBridge shared];
        bridge.canPrevious = can_previous ? YES : NO;
        bridge.canNext = can_next ? YES : NO;
        bridge.queueIndex = (NSUInteger)queue_index;
        bridge.queueCount = (NSUInteger)queue_count;
        if (bridge.active) {
            [bridge publishNowPlaying];
        } else {
            [bridge applyCommandCapabilities];
        }
    });
}

void mftp_music_activate_app(void) {
    dispatch_async(dispatch_get_main_queue(), ^{
        [NSApp activateIgnoringOtherApps:YES];
    });
}
