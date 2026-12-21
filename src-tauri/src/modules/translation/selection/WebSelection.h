#pragma once

typedef enum {
  SelectNoGesture, SelectByKeyboard, SelectByDrag, SelectByClicks, SelectByExtension,
  SelectByShortDrag, SelectByKeyExtension
} SelectionInputKind;

static BOOL keyboardInput(SelectionInputKind kind) {
  return kind == SelectByKeyboard || kind == SelectByKeyExtension;
}

typedef struct {
  SelectionInputKind kind;
  CGPoint origin, end;
  NSTimeInterval releasedAt;
} SelectionInput;

typedef enum {
  SelectionAXDefault, SelectionAXChromium, SelectionAXElectron
} SelectionAXMode;

static BOOL selectionDebugEnabled(void) {
  static BOOL enabledFlag;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    const char *env = getenv("MFTP_SELECTION_DEBUG");
    enabledFlag = env && env[0] != '\0' && strcmp(env, "0") != 0;
  });
  return enabledFlag;
}

static BOOL markerRangeCollapsed(id value) {
  if (!value)
    return YES;
  if (CFGetTypeID((__bridge CFTypeRef)value) != AXTextMarkerRangeGetTypeID())
    return NO;
  AXTextMarkerRangeRef range = (__bridge AXTextMarkerRangeRef)value;
  id start = CFBridgingRelease(AXTextMarkerRangeCopyStartMarker(range));
  id end = CFBridgingRelease(AXTextMarkerRangeCopyEndMarker(range));
  return !start || !end || CFEqual((__bridge CFTypeRef)start, (__bridge CFTypeRef)end);
}

static BOOL sameMarkerRange(id a, id b) {
  if (!a || !b)
    return a == b;
  if (CFEqual((__bridge CFTypeRef)a, (__bridge CFTypeRef)b))
    return YES;
  if (CFGetTypeID((__bridge CFTypeRef)a) != AXTextMarkerRangeGetTypeID() ||
      CFGetTypeID((__bridge CFTypeRef)b) != AXTextMarkerRangeGetTypeID())
    return NO;
  AXTextMarkerRangeRef ra = (__bridge AXTextMarkerRangeRef)a;
  AXTextMarkerRangeRef rb = (__bridge AXTextMarkerRangeRef)b;
  id sa = CFBridgingRelease(AXTextMarkerRangeCopyStartMarker(ra));
  id ea = CFBridgingRelease(AXTextMarkerRangeCopyEndMarker(ra));
  id sb = CFBridgingRelease(AXTextMarkerRangeCopyStartMarker(rb));
  id eb = CFBridgingRelease(AXTextMarkerRangeCopyEndMarker(rb));
  return sa && ea && sb && eb &&
         CFEqual((__bridge CFTypeRef)sa, (__bridge CFTypeRef)sb) &&
         CFEqual((__bridge CFTypeRef)ea, (__bridge CFTypeRef)eb);
}

static CFIndex markerIndex(AXUIElementRef element, id marker) {
  if (!element || !marker || CFGetTypeID((__bridge CFTypeRef)marker) != AXTextMarkerGetTypeID())
    return kCFNotFound;
  id number = parameterized(element, CFSTR("AXIndexForTextMarker"), marker);
  CFIndex index;
  if (!number || CFGetTypeID((__bridge CFTypeRef)number) != CFNumberGetTypeID() ||
      !CFNumberGetValue((__bridge CFNumberRef)number, kCFNumberCFIndexType, &index) ||
      index < 0 || index == NSNotFound)
    return kCFNotFound;
  return index;
}

static BOOL markerRangeOffsets(AXUIElementRef element, id value, CFRange *bounds) {
  if (!element || !value ||
      CFGetTypeID((__bridge CFTypeRef)value) != AXTextMarkerRangeGetTypeID())
    return NO;
  AXTextMarkerRangeRef range = (__bridge AXTextMarkerRangeRef)value;
  id first = CFBridgingRelease(AXTextMarkerRangeCopyStartMarker(range));
  id last = CFBridgingRelease(AXTextMarkerRangeCopyEndMarker(range));
  CFIndex a = markerIndex(element, first);
  CFIndex b = markerIndex(element, last);
  if (a == kCFNotFound || b == kCFNotFound)
    return NO;
  *bounds = CFRangeMake(MIN(a, b), MAX(a, b) - MIN(a, b));
  return YES;
}

static id markerRangePrefix(AXUIElementRef element, CFRange offsets) {
  CFIndex length = (CFIndex)selectionLimit;
  if (offsets.location > LONG_MAX - length)
    return nil;
  id first = parameterized(element, CFSTR("AXTextMarkerForIndex"), @(offsets.location));
  id last = parameterized(element, CFSTR("AXTextMarkerForIndex"), @(offsets.location + length));
  if (markerIndex(element, first) != offsets.location ||
      markerIndex(element, last) != offsets.location + length)
    return nil;
  return CFBridgingRelease(AXTextMarkerRangeCreate(
      kCFAllocatorDefault, (__bridge AXTextMarkerRef)first, (__bridge AXTextMarkerRef)last));
}

// Hash a bounded prefix of UTF-16 code units so mouse-down baselines never retain plaintext.
static uint64_t fingerprintText(NSString *text) {
  uint64_t hash = 14695981039346656037ULL;
  NSUInteger limit = MIN(text.length, selectionLimit);
  unichar buffer[256];
  for (NSUInteger offset = 0; offset < limit;) {
    NSUInteger chunk = MIN((NSUInteger)(sizeof(buffer) / sizeof(*buffer)), limit - offset);
    [text getCharacters:buffer range:NSMakeRange(offset, chunk)];
    for (NSUInteger i = 0; i < chunk; i++) {
      hash ^= (uint64_t)buffer[i];
      hash *= 1099511628211ULL;
    }
    offset += chunk;
  }
  return hash;
}

static BOOL isExcludedDirectRole(id role) {
  if (![role isKindOfClass:NSString.class])
    return NO;
  static NSSet<NSString *> *excluded;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    excluded = [NSSet setWithArray:@[
      (__bridge NSString *)kAXImageRole,
      (__bridge NSString *)kAXButtonRole,
      (__bridge NSString *)kAXScrollBarRole,
      (__bridge NSString *)kAXValueIndicatorRole,
      (__bridge NSString *)kAXSliderRole,
      (__bridge NSString *)kAXSplitterRole,
      (__bridge NSString *)kAXSplitGroupRole,
      (__bridge NSString *)kAXToolbarRole,
      (__bridge NSString *)kAXTabGroupRole,
      @"AXTab",
      (__bridge NSString *)kAXRadioButtonRole,
      (__bridge NSString *)kAXCheckBoxRole,
      (__bridge NSString *)kAXPopUpButtonRole,
      (__bridge NSString *)kAXMenuButtonRole,
      (__bridge NSString *)kAXMenuBarRole,
      (__bridge NSString *)kAXMenuBarItemRole,
      (__bridge NSString *)kAXMenuRole,
      (__bridge NSString *)kAXMenuItemRole,
      (__bridge NSString *)kAXDisclosureTriangleRole,
      (__bridge NSString *)kAXIncrementorRole,
      (__bridge NSString *)kAXColorWellRole,
      (__bridge NSString *)kAXProgressIndicatorRole,
      (__bridge NSString *)kAXBusyIndicatorRole,
      (__bridge NSString *)kAXRulerRole,
      (__bridge NSString *)kAXRulerMarkerRole,
      (__bridge NSString *)kAXMatteRole,
      (__bridge NSString *)kAXGrowAreaRole,
      @"AXDockItem",
      @"AXHandle",
      (__bridge NSString *)kAXRelevanceIndicatorRole,
      @"AXLevelIndicator",
      (__bridge NSString *)kAXWindowRole,
      (__bridge NSString *)kAXApplicationRole,
    ]];
  });
  return [excluded containsObject:role];
}

static BOOL isExcludedAncestorRole(id role) {
  if (![role isKindOfClass:NSString.class])
    return NO;
  static NSSet<NSString *> *excluded;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    excluded = [NSSet setWithArray:@[
      (__bridge NSString *)kAXButtonRole,
      @"AXTab",
      (__bridge NSString *)kAXTabGroupRole,
      (__bridge NSString *)kAXMenuItemRole,
      (__bridge NSString *)kAXMenuBarItemRole,
      (__bridge NSString *)kAXPopUpButtonRole,
      (__bridge NSString *)kAXMenuButtonRole,
      (__bridge NSString *)kAXCheckBoxRole,
      (__bridge NSString *)kAXRadioButtonRole,
      (__bridge NSString *)kAXToolbarRole,
      (__bridge NSString *)kAXScrollBarRole,
      (__bridge NSString *)kAXSliderRole,
      (__bridge NSString *)kAXDisclosureTriangleRole,
    ]];
  });
  return [excluded containsObject:role];
}

static BOOL isExcludedSubrole(id subrole) {
  if (![subrole isKindOfClass:NSString.class])
    return NO;
  static NSSet<NSString *> *excluded;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    excluded = [NSSet setWithArray:@[
      (__bridge NSString *)kAXSecureTextFieldSubrole,
      (__bridge NSString *)kAXCloseButtonSubrole,
      (__bridge NSString *)kAXMinimizeButtonSubrole,
      (__bridge NSString *)kAXZoomButtonSubrole,
      (__bridge NSString *)kAXFullScreenButtonSubrole,
      (__bridge NSString *)kAXToolbarButtonSubrole,
      (__bridge NSString *)kAXSortButtonSubrole,
    ]];
  });
  return [excluded containsObject:subrole];
}

static BOOL isExcludedControl(AXUIElementRef element) {
  if (!element)
    return NO;
  id role = attribute(element, kAXRoleAttribute);
  id subrole = attribute(element, kAXSubroleAttribute);
  if (isExcludedDirectRole(role) || isExcludedSubrole(subrole))
    return YES;
  id parent = attribute(element, kAXParentAttribute);
  for (unsigned depth = 0; parent && depth < 3; depth++) {
    AXUIElementRef ancestor = (__bridge AXUIElementRef)parent;
    AXUIElementSetMessagingTimeout(ancestor, 0.15);
    id parentRole = attribute(ancestor, kAXRoleAttribute);
    if ([parentRole isEqual:@"AXWebArea"] ||
        [parentRole isEqual:(__bridge NSString *)kAXTextAreaRole] ||
        [parentRole isEqual:(__bridge NSString *)kAXTextFieldRole] ||
        [parentRole isEqual:(__bridge NSString *)kAXScrollAreaRole] ||
        [parentRole isEqual:(__bridge NSString *)kAXWindowRole])
      break;
    if (isExcludedAncestorRole(parentRole) ||
        isExcludedSubrole(attribute(ancestor, kAXSubroleAttribute)))
      return YES;
    parent = attribute(ancestor, kAXParentAttribute);
  }
  return NO;
}

static id windowOfElement(AXUIElementRef element) {
  if (!element)
    return nil;
  id direct = attribute(element, kAXWindowAttribute);
  if (direct)
    return direct;
  id node = (__bridge id)element;
  for (unsigned depth = 0; node && depth < 32; depth++) {
    AXUIElementRef current = (__bridge AXUIElementRef)node;
    AXUIElementSetMessagingTimeout(current, 0.15);
    if ([attribute(current, kAXRoleAttribute) isEqual:(__bridge NSString *)kAXWindowRole])
      return node;
    node = attribute(current, kAXParentAttribute);
  }
  return nil;
}

static BOOL sameWindow(AXUIElementRef a, AXUIElementRef b) {
  if (!a || !b)
    return NO;
  if (CFEqual(a, b))
    return YES;
  id wa = windowOfElement(a);
  id wb = windowOfElement(b);
  return wa && wb && CFEqual((__bridge CFTypeRef)wa, (__bridge CFTypeRef)wb);
}

static CGRect selectionBounds(AXUIElementRef element) {
  if (!element)
    return CGRectNull;
  id range = attribute(element, kAXSelectedTextRangeAttribute);
  CFRange selected;
  id value = nil;
  if (selectedRange(range, &selected) && selected.length > 0)
    value = parameterized(element, kAXBoundsForRangeParameterizedAttribute, range);
  if (!value) {
    id marker = attribute(element, CFSTR("AXSelectedTextMarkerRange"));
    if (marker && !markerRangeCollapsed(marker))
      value = parameterized(element, CFSTR("AXBoundsForTextMarkerRange"), marker);
  }
  CGRect bounds;
  if (!value || CFGetTypeID((__bridge CFTypeRef)value) != AXValueGetTypeID() ||
      !AXValueGetValue((__bridge AXValueRef)value, kAXValueCGRectType, &bounds) ||
      CGRectIsInfinite(bounds) || !isfinite(bounds.origin.x) || !isfinite(bounds.origin.y) ||
      !isfinite(bounds.size.width) || !isfinite(bounds.size.height) ||
      bounds.size.width <= 0 || bounds.size.height <= 0)
    return CGRectNull;
  return bounds;
}

// Per-element selection baseline. Never retains plaintext.
@interface MFTPSelectionSample : NSObject
@property(nonatomic, strong) id element;
@property(nonatomic) BOOL known;
@property(nonatomic) BOOL empty;
@property(nonatomic) BOOL hasRange;
@property(nonatomic) CFRange range;
@property(nonatomic, strong) id markerRange;
@property(nonatomic) BOOL hasTextFingerprint;
@property(nonatomic) NSUInteger textLength;
@property(nonatomic) uint64_t textHash;
@end
@implementation MFTPSelectionSample
@end

// The serial reader captures samples. Only accepted keyboard results advance the baseline.
@interface MFTPSelectionPress : NSObject
@property(nonatomic) pid_t pid;
@property(nonatomic) NSTimeInterval sampledAt;
@property(nonatomic, strong) NSArray<MFTPSelectionSample *> *samples;
- (MFTPSelectionSample *)sampleForElement:(AXUIElementRef)element;
@end

@implementation MFTPSelectionPress
- (MFTPSelectionSample *)sampleForElement:(AXUIElementRef)element {
  if (!element)
    return nil;
  for (MFTPSelectionSample *sample in self.samples) {
    if (sample.element && CFEqual((__bridge CFTypeRef)sample.element, element))
      return sample;
  }
  return nil;
}
@end

static MFTPSelectionSample *sampleElementSelection(AXUIElementRef element, NSString *knownText,
                                                  BOOL rangesOnly) {
  MFTPSelectionSample *sample = [MFTPSelectionSample new];
  if (!element)
    return sample;
  sample.element = (__bridge id)element;

  CFTypeRef rawRange = NULL;
  AXError rangeErr = AXUIElementCopyAttributeValue(element, kAXSelectedTextRangeAttribute, &rawRange);
  id rangeObj = CFBridgingRelease(rawRange);
  CFRange bounds = CFRangeMake(0, 0);
  if (rangeErr == kAXErrorSuccess && selectedRange(rangeObj, &bounds)) {
    sample.known = YES;
    sample.hasRange = YES;
    sample.range = bounds;
  } else if (rangeErr == kAXErrorNoValue) {
    sample.known = YES;
  }

  CFTypeRef rawMarker = NULL;
  AXError markerErr =
      AXUIElementCopyAttributeValue(element, CFSTR("AXSelectedTextMarkerRange"), &rawMarker);
  id markerObj = CFBridgingRelease(rawMarker);
  if (markerErr == kAXErrorSuccess && markerObj) {
    sample.known = YES;
    if (!markerRangeCollapsed(markerObj))
      sample.markerRange = markerObj;
  } else if (markerErr == kAXErrorNoValue) {
    sample.known = YES;
  }

  BOOL nonEmptyRange = sample.hasRange && sample.range.length > 0;
  BOOL nonEmptyMarker = sample.markerRange != nil;
  if (rangesOnly) {
    // Shift alone is also used for typing. Never read text until navigation changes a range.
    if (rangeErr == kAXErrorCannotComplete || markerErr == kAXErrorCannotComplete)
      sample.known = NO;
    sample.empty = !nonEmptyRange && !nonEmptyMarker;
    return sample;
  }
  if (knownText.length > 0) {
    sample.known = YES;
    sample.hasTextFingerprint = YES;
    sample.textLength = knownText.length;
    sample.textHash = fingerprintText(knownText);
  } else if (!nonEmptyRange && !nonEmptyMarker &&
             rangeErr != kAXErrorCannotComplete && markerErr != kAXErrorCannotComplete) {
    CFTypeRef rawText = NULL;
    AXError textErr = AXUIElementCopyAttributeValue(element, kAXSelectedTextAttribute, &rawText);
    id textObj = CFBridgingRelease(rawText);
    if (textErr == kAXErrorSuccess && [textObj isKindOfClass:NSString.class]) {
      sample.known = YES;
      NSString *str = textObj;
      if (str.length > 0) {
        sample.hasTextFingerprint = YES;
        sample.textLength = str.length;
        sample.textHash = fingerprintText(str);
      }
    } else if (textErr == kAXErrorNoValue) {
      sample.known = YES;
    }
  }
  sample.empty = sample.known && !nonEmptyRange && !nonEmptyMarker &&
                 !(sample.hasTextFingerprint && sample.textLength > 0);
  return sample;
}

static BOOL samplesDiffer(MFTPSelectionSample *before, MFTPSelectionSample *after) {
  if (!before || !before.known || !after || !after.known)
    return NO;
  if (before.empty)
    return !after.empty;
  if (before.markerRange && after.markerRange)
    return !sameMarkerRange(before.markerRange, after.markerRange);
  if (before.hasRange && after.hasRange && before.range.length > 0 && after.range.length > 0)
    return before.range.location != after.range.location ||
           before.range.length != after.range.length;
  if (before.hasTextFingerprint && after.hasTextFingerprint)
    return before.textLength != after.textLength || before.textHash != after.textHash;
  return NO;
}

static void addBaselineSample(NSMutableArray<MFTPSelectionSample *> *samples, id candidate) {
  if (!candidate)
    return;
  AXUIElementRef element = (__bridge AXUIElementRef)candidate;
  for (MFTPSelectionSample *existing in samples) {
    if (existing.element && CFEqual((__bridge CFTypeRef)existing.element, element))
      return;
  }
  AXUIElementSetMessagingTimeout(element, 0.15);
  if (secure(element))
    return;
  [samples addObject:sampleElementSelection(element, nil, NO)];
}

static void snapshotMousePress(pid_t pid, CGPoint point, MFTPSelectionPress *press) {
  AXUIElementRef app = AXUIElementCreateApplication(pid);
  if (!app)
    return;
  AXUIElementSetMessagingTimeout(app, 0.15);
  AXUIElementRef hit = NULL;
  AXUIElementCopyElementAtPosition(app, point.x, point.y, &hit);
  id hitObj = CFBridgingRelease(hit);
  id focused = attribute(app, kAXFocusedUIElementAttribute);
  CFRelease(app);

  if (focused)
    AXUIElementSetMessagingTimeout((__bridge AXUIElementRef)focused, 0.15);
  if (secure((__bridge AXUIElementRef)focused))
    return;

  NSMutableArray<MFTPSelectionSample *> *samples = [NSMutableArray arrayWithCapacity:4];
  if (hitObj) {
    AXUIElementRef hitEl = (__bridge AXUIElementRef)hitObj;
    AXUIElementSetMessagingTimeout(hitEl, 0.15);
    if (!isExcludedControl(hitEl)) {
      id node = hitObj;
      BOOL capturedLeaf = NO, capturedEditor = NO, capturedWeb = NO;
      for (unsigned depth = 0; node && depth < 32; depth++) {
        AXUIElementRef el = (__bridge AXUIElementRef)node;
        AXUIElementSetMessagingTimeout(el, 0.15);
        if (secure(el))
          return;
        id role = attribute(el, kAXRoleAttribute);
        if ([role isEqual:(__bridge NSString *)kAXWindowRole] ||
            [role isEqual:(__bridge NSString *)kAXApplicationRole])
          break;
        if (!capturedLeaf && textRole(role)) {
          addBaselineSample(samples, node);
          capturedLeaf = YES;
        }
        if (!capturedEditor &&
            ([role isEqual:(__bridge NSString *)kAXTextAreaRole] ||
             [role isEqual:(__bridge NSString *)kAXTextFieldRole])) {
          addBaselineSample(samples, node);
          capturedEditor = YES;
        }
        if ([role isEqual:@"AXWebArea"]) {
          addBaselineSample(samples, node);
          capturedWeb = YES;
          break;
        }
        node = attribute(el, kAXParentAttribute);
      }
      if (!capturedWeb && !capturedEditor && !capturedLeaf)
        addBaselineSample(samples, hitObj);
    }
  }

  if (focused) {
    id role = attribute((__bridge AXUIElementRef)focused, kAXRoleAttribute);
    if (textRole(role) || [role isEqual:@"AXWebArea"])
      addBaselineSample(samples, focused);
    id node = attribute((__bridge AXUIElementRef)focused, kAXParentAttribute);
    for (unsigned depth = 0; node && depth < 16; depth++) {
      AXUIElementRef el = (__bridge AXUIElementRef)node;
      AXUIElementSetMessagingTimeout(el, 0.15);
      id parentRole = attribute(el, kAXRoleAttribute);
      if ([parentRole isEqual:(__bridge NSString *)kAXWindowRole] ||
          [parentRole isEqual:(__bridge NSString *)kAXApplicationRole])
        break;
      if ([parentRole isEqual:@"AXWebArea"]) {
        addBaselineSample(samples, node);
        break;
      }
      node = attribute(el, kAXParentAttribute);
    }
  }

  press.samples = samples;
  press.sampledAt = NSProcessInfo.processInfo.systemUptime;
}

static BOOL selectionConfirmed(AXUIElementRef element, SelectionInput input,
                               MFTPSelectionPress *press, NSString *knownText) {
  if (press && press.sampledAt > 0 && press.sampledAt <= input.releasedAt) {
    MFTPSelectionSample *before = [press sampleForElement:element];
    if (before && before.known) {
      MFTPSelectionSample *after = sampleElementSelection(element, knownText, NO);
      return samplesDiffer(before, after);
    }
  }
  // A slight wobble over an old selection also intersects its bounds.
  if (input.kind == SelectByShortDrag)
    return NO;
  // When no pre-release baseline was available (e.g. async AX wakeup), require geometry proof.
  CGRect bounds = selectionBounds(element);
  if (CGRectIsNull(bounds))
    return NO;
  CGRect padded = CGRectInset(bounds, -6, -6);
  return CGRectContainsPoint(padded, input.origin) || CGRectContainsPoint(padded, input.end);
}

static SelectionAXMode detectBundleAXMode(NSString *bundleIdentifier, NSURL *bundleURL) {
  if ([bundleIdentifier isEqualToString:@"com.microsoft.VSCode"] ||
      [bundleIdentifier isEqualToString:@"com.microsoft.VSCodeInsiders"] ||
      [bundleIdentifier isEqualToString:@"com.todesktop.230313mzl4w4u92"] ||
      [bundleIdentifier isEqualToString:@"md.obsidian"])
    return SelectionAXElectron;
  if ([bundleIdentifier isEqualToString:@"com.google.Chrome"] ||
      [bundleIdentifier hasPrefix:@"com.google.Chrome."] ||
      [bundleIdentifier isEqualToString:@"com.microsoft.edgemac"] ||
      [bundleIdentifier hasPrefix:@"com.microsoft.edgemac."] ||
      [bundleIdentifier isEqualToString:@"com.brave.Browser"] ||
      [bundleIdentifier hasPrefix:@"com.brave.Browser."] ||
      [bundleIdentifier isEqualToString:@"company.thebrowser.Browser"] ||
      [bundleIdentifier isEqualToString:@"com.vivaldi.Vivaldi"] ||
      [bundleIdentifier isEqualToString:@"com.operasoftware.Opera"] ||
      [bundleIdentifier isEqualToString:@"org.chromium.Chromium"] ||
      [bundleIdentifier isEqualToString:@"com.citrolabs.ego"] ||
      [bundleIdentifier hasPrefix:@"com.citrolabs.ego."])
    return SelectionAXChromium;

  NSString *path = bundleURL.path;
  if (!path.length)
    return SelectionAXDefault;

  static NSMutableDictionary<NSString *, NSNumber *> *cache;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    cache = [NSMutableDictionary dictionary];
  });
  @synchronized(cache) {
    NSNumber *cached = cache[path];
    if (cached)
      return (SelectionAXMode)cached.integerValue;
  }

  SelectionAXMode detected = SelectionAXDefault;
  NSFileManager *fm = NSFileManager.defaultManager;
  NSString *frameworksDir = [path stringByAppendingPathComponent:@"Contents/Frameworks"];
  BOOL isDir = NO;
  if ([fm fileExistsAtPath:frameworksDir isDirectory:&isDir] && isDir) {
    NSString *electronFw =
        [frameworksDir stringByAppendingPathComponent:@"Electron Framework.framework"];
    if ([fm fileExistsAtPath:electronFw]) {
      detected = SelectionAXElectron;
    } else {
      NSArray<NSString *> *entries = [fm contentsOfDirectoryAtPath:frameworksDir error:nil];
      for (NSString *entry in entries) {
        if (![entry hasSuffix:@".framework"])
          continue;
        NSString *fwPath = [frameworksDir stringByAppendingPathComponent:entry];
        NSString *currentIcu =
            [fwPath stringByAppendingPathComponent:@"Versions/Current/Resources/icudtl.dat"];
        NSString *directIcu = [fwPath stringByAppendingPathComponent:@"Resources/icudtl.dat"];
        if ([fm fileExistsAtPath:currentIcu] || [fm fileExistsAtPath:directIcu]) {
          detected = SelectionAXChromium;
          break;
        }
      }
    }
  }

  @synchronized(cache) {
    if (cache.count >= 128)
      [cache removeAllObjects];
    cache[path] = @(detected);
  }
  return detected;
}
