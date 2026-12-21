// An in-memory AX provider exercising WebKit, Chromium and Electron selection models.
static NSString *fixtureWebText;
static NSDictionary<NSNumber *, NSValue *> *fixtureFrames;
static BOOL fixtureNoMarkerIndex;
static BOOL fixtureNoBounds;
static NSUInteger largestTextRequest;

static void fixtureSetWebText(NSString *text) {
  fixtureWebText = text;
  NSMutableDictionary *frames = [NSMutableDictionary dictionary];
  CGFloat x = 0, y = 0;
  for (NSUInteger i = 0; i < text.length;) {
    NSRange range = [text rangeOfComposedCharacterSequenceAtIndex:i];
    if ([text characterAtIndex:i] == '\n') {
      x = 0;
      y += 20;
    } else {
      frames[@(i)] = [NSValue valueWithRect:NSMakeRect(x, y, 10, 10)];
      x += 10;
    }
    i = NSMaxRange(range);
  }
  fixtureFrames = frames;
}

static id fixtureMarker(NSUInteger offset) {
  return CFBridgingRelease(
      AXTextMarkerCreate(kCFAllocatorDefault, (const UInt8 *)&offset, sizeof(offset)));
}

static NSUInteger fixtureMarkerOffset(CFTypeRef value) {
  assert(value && CFGetTypeID(value) == AXTextMarkerGetTypeID());
  AXTextMarkerRef marker = (AXTextMarkerRef)value;
  assert(AXTextMarkerGetLength(marker) == sizeof(NSUInteger));
  NSUInteger offset;
  memcpy(&offset, AXTextMarkerGetBytePtr(marker), sizeof(offset));
  return offset;
}

static id fixtureWebRange(NSRange range, BOOL marker) {
  if (!marker) {
    CFRange offsets = CFRangeMake((CFIndex)range.location, (CFIndex)range.length);
    return CFBridgingRelease(AXValueCreate(kAXValueCFRangeType, &offsets));
  }
  id a = fixtureMarker(range.location), b = fixtureMarker(NSMaxRange(range));
  return CFBridgingRelease(AXTextMarkerRangeCreate(
      kCFAllocatorDefault, (__bridge AXTextMarkerRef)a, (__bridge AXTextMarkerRef)b));
}

static NSRange fixtureWebOffsets(CFTypeRef value) {
  if (CFGetTypeID(value) == AXTextMarkerRangeGetTypeID()) {
    id a = CFBridgingRelease(AXTextMarkerRangeCopyStartMarker((AXTextMarkerRangeRef)value));
    id b = CFBridgingRelease(AXTextMarkerRangeCopyEndMarker((AXTextMarkerRangeRef)value));
    NSUInteger start = fixtureMarkerOffset((__bridge CFTypeRef)a);
    NSUInteger end = fixtureMarkerOffset((__bridge CFTypeRef)b);
    assert(end >= start);
    return NSMakeRange(start, end - start);
  }
  CFRange offsets;
  assert(selectedRange((__bridge id)value, &offsets));
  return NSMakeRange((NSUInteger)offsets.location, (NSUInteger)offsets.length);
}

static void fixtureSetNode(NSString *name, NSDictionary *values) {
  NSMutableDictionary *nodes = [nodeAttributes mutableCopy];
  nodes[name] = values;
  nodeAttributes = nodes;
}

static AXError fixtureWebParameter(AXUIElementRef element, CFStringRef key,
                                   CFTypeRef value, CFTypeRef *out) {
  id result = nil;
  if (CFEqual(key, CFSTR("AXIndexForTextMarker"))) {
    if (fixtureNoMarkerIndex)
      return kAXErrorParameterizedAttributeUnsupported;
    result = @(fixtureMarkerOffset(value));
  } else if (CFEqual(key, CFSTR("AXTextMarkerForIndex"))) {
    if (fixtureNoMarkerIndex)
      return kAXErrorParameterizedAttributeUnsupported;
    NSUInteger index = [(__bridge NSNumber *)value unsignedIntegerValue];
    if (index <= fixtureWebText.length)
      result = fixtureMarker(index);
  } else if (CFEqual(key, kAXStringForRangeParameterizedAttribute) ||
             CFEqual(key, CFSTR("AXStringForTextMarkerRange"))) {
    NSRange range = fixtureWebOffsets(value);
    assert(NSMaxRange(range) <= fixtureWebText.length);
    largestTextRequest = MAX(largestTextRequest, range.length);
    result = [fixtureWebText substringWithRange:range];
  } else if (CFEqual(key, kAXBoundsForRangeParameterizedAttribute) ||
             CFEqual(key, CFSTR("AXBoundsForTextMarkerRange"))) {
    if (fixtureNoBounds)
      return kAXErrorParameterizedAttributeUnsupported;
    NSRange range = fixtureWebOffsets(value);
    CGRect bounds = CGRectNull;
    for (NSNumber *start in fixtureFrames)
      if (NSLocationInRange(start.unsignedIntegerValue, range))
        bounds = CGRectUnion(bounds, fixtureFrames[start].rectValue);
    if (!CGRectIsNull(bounds))
      result = axBounds(bounds);
  } else {
    return kAXErrorParameterizedAttributeUnsupported;
  }
  if (!result)
    return kAXErrorNoValue;
  *out = CFBridgingRetain(result);
  return kAXErrorSuccess;
}

static void fixtureSetWebRange(NSString *document, BOOL marker, NSRange range) {
  hitNode = document;
  NSMutableDictionary *values = [@{@"AXRole" : @"AXWebArea", @"AXWindow" : @"win"} mutableCopy];
  if (range.location != NSNotFound) {
    values[marker ? @"AXSelectedTextMarkerRange" : @"AXSelectedTextRange"] =
        fixtureWebRange(range, marker);
    // A collapsed control range may coexist with the document selection.
    if (marker)
      values[@"AXSelectedTextRange"] = axRange(0);
  }
  nodeAttributes = @{
    @42 : @{@"AXFocusedUIElement" : document},
    @"win" : @{@"AXRole" : @"AXWindow"},
    document : values,
  };
}

static MFTPSelectionPress *fixturePress(NSString *document, BOOL marker, NSRange old,
                                        CGPoint origin) {
  fixtureSetWebRange(document, marker, old);
  MFTPSelectionPress *press = [MFTPSelectionPress new];
  press.pid = 42;
  snapshotMousePress(42, origin, press);
  return press;
}

static NSString *fixtureReadWeb(MFTPSelectionPress *press, SelectionInputKind kind, CGPoint origin,
                                CGPoint end, NSTimeInterval releasedAt, ReadStatus *status) {
  SelectionInput input = {.kind = kind, .origin = origin, .end = end, .releasedAt = releasedAt};
  id source = @"unset by reader";
  NSString *result = readSelection(42, input, press, status, &source, NULL);
  assert(!source && *status != ReadCopyable);
  return result;
}

static void checkWebGestures(BOOL marker) {
  fixtureSetWebText(@"Hi\nwelcome");
  NSString *doc = @"web document";
  NSRange none = NSMakeRange(NSNotFound, 0), all = NSMakeRange(0, fixtureWebText.length);
  CGPoint first = CGPointMake(7, 5), last = CGPointMake(64, 25), margin = CGPointMake(-12, 5);
  ReadStatus status;

  for (int reverse = 0; reverse < 2; reverse++) {
    CGPoint from = reverse ? last : first, to = reverse ? first : last;
    MFTPSelectionPress *before = fixturePress(doc, marker, none, from);
    fixtureSetWebRange(doc, marker, all);
    assert([fixtureReadWeb(before, SelectByDrag, from, to, DBL_MAX, &status)
        isEqual:fixtureWebText]);
    assert(status == ReadText);
  }

  // Starting a drag from line margin into text succeeds when selection actually changes.
  MFTPSelectionPress *before = fixturePress(doc, marker, NSMakeRange(0, 0), margin);
  fixtureSetWebRange(doc, marker, NSMakeRange(0, 2));
  assert([fixtureReadWeb(before, SelectByDrag, margin, CGPointMake(15, 5), DBL_MAX, &status)
      isEqual:@"Hi"]);

  // A stale selection (unchanged from mouse-down) must be rejected.
  before = fixturePress(doc, marker, all, first);
  fixtureSetWebRange(doc, marker, all);
  assert(!fixtureReadWeb(before, SelectByDrag, first, last, DBL_MAX, &status));

  // Double-click and Shift-extension confirm fresh selections.
  CGPoint middle = CGPointMake(34, 25);
  before = fixturePress(doc, marker, none, middle);
  fixtureSetWebRange(doc, marker, NSMakeRange(3, 7));
  assert([fixtureReadWeb(before, SelectByClicks, middle, middle, DBL_MAX, &status)
      isEqual:@"welcome"]);
  before = fixturePress(doc, marker, NSMakeRange(3, 2), middle);
  fixtureSetWebRange(doc, marker, NSMakeRange(3, 4));
  assert([fixtureReadWeb(before, SelectByExtension, middle, middle, DBL_MAX, &status)
      isEqual:@"welc"]);

  // A late snapshot with no bounding geometry cannot revive an unverified selection.
  fixtureNoBounds = YES;
  before = fixturePress(doc, marker, NSMakeRange(0, 0), first);
  fixtureSetWebRange(doc, marker, NSMakeRange(0, 2));
  assert(!fixtureReadWeb(before, SelectByDrag, first, CGPointMake(15, 5), 0, &status));
  // With a busy provider on mouse-down and no bounds, unverified selections stay rejected.
  fixtureRangesBusy = YES;
  before = fixturePress(doc, marker, NSMakeRange(0, 0), first);
  fixtureRangesBusy = NO;
  fixtureSetWebRange(doc, marker, NSMakeRange(0, 2));
  assert(!fixtureReadWeb(before, SelectByDrag, first, CGPointMake(15, 5), DBL_MAX, &status));
  fixtureNoBounds = NO;

  // Secure focused fields block selection reads.
  before = fixturePress(doc, marker, none, first);
  fixtureSetWebRange(doc, marker, all);
  nodeAttributes = @{
    doc : nodeAttributes[doc],
    @"win" : @{@"AXRole" : @"AXWindow"},
    @42 : @{@"AXFocusedUIElement" : @"secret"},
    @"secret" : @{@"AXSubrole" : (__bridge NSString *)kAXSecureTextFieldSubrole},
  };
  assert(!fixtureReadWeb(before, SelectByDrag, first, last, DBL_MAX, &status));
}

static void checkShortDrags(BOOL marker) {
  fixtureSetWebText(@"Hi");
  NSString *doc = @"short drag";
  CGPoint left = CGPointMake(4, 5), right = CGPointMake(6, 5);
  ReadStatus status;
  for (int reverse = 0; reverse < 2; reverse++) {
    CGPoint from = reverse ? right : left, to = reverse ? left : right;
    mouseOrigin = from;
    externalMouseDown = YES;
    SelectionInputKind kind = selectionGesture(to, 1, NO);
    assert(kind != SelectNoGesture && !externalMouseDown);
    assert(selectionGesture(to, 1, NO) == SelectNoGesture);
    MFTPSelectionPress *press = fixturePress(doc, marker, NSMakeRange(0, 0), from);
    fixtureSetWebRange(doc, marker, NSMakeRange(0, 1));
    assert([fixtureReadWeb(press, kind, from, to, DBL_MAX, &status) isEqual:@"H"]);
    // A small wobble over an existing selection passes the geometric test alone.
    assert(!fixtureReadWeb(nil, kind, from, to, DBL_MAX, &status));
    assert(!fixtureReadWeb(press, kind, from, to, 0, &status));
    press = fixturePress(doc, marker, NSMakeRange(0, 1), from);
    assert(!fixtureReadWeb(press, kind, from, to, DBL_MAX, &status));
    fixtureSetWebRange(doc, marker, NSMakeRange(0, 0));
    assert(!fixtureReadWeb(press, kind, from, to, DBL_MAX, &status));
  }
  externalMouseDown = YES;
  assert(selectionGesture(mouseOrigin, 1, NO) == SelectNoGesture);
  externalMouseDown = YES;
  assert(selectionGesture(left, 2, NO) == SelectByClicks);
  externalMouseDown = YES;
  assert(selectionGesture(left, 1, YES) == SelectByExtension);
}

static void checkChromiumWithoutMarkerIndex(void) {
  // Real Chromium browsers (Edge / Chrome / ego lite) often omit AXIndexForTextMarker
  // and AXBoundsForTextMarkerRange, while still exposing AXSelectedTextMarkerRange.
  fixtureNoMarkerIndex = YES;
  fixtureNoBounds = YES;
  fixtureSetWebText(@"hello chromium");
  NSString *doc = @"edge web area";
  CGPoint start = CGPointMake(4, 5), end = CGPointMake(80, 5);
  ReadStatus status;

  MFTPSelectionPress *before = fixturePress(doc, YES, NSMakeRange(0, 0), start);
  fixtureSetWebRange(doc, YES, NSMakeRange(0, 14));
  assert([fixtureReadWeb(before, SelectByDrag, start, end, DBL_MAX, &status)
      isEqual:@"hello chromium"]);
  assert(status == ReadText);

  // Unchanged marker range is still detected via CFEqual without AXIndexForTextMarker.
  before = fixturePress(doc, YES, NSMakeRange(0, 14), start);
  fixtureSetWebRange(doc, YES, NSMakeRange(0, 14));
  assert(!fixtureReadWeb(before, SelectByDrag, start, end, DBL_MAX, &status));

  // Changing from one non-empty marker range to another succeeds.
  fixtureSetWebRange(doc, YES, NSMakeRange(6, 8));
  assert([fixtureReadWeb(before, SelectByDrag, start, end, DBL_MAX, &status)
      isEqual:@"chromium"]);

  fixtureNoMarkerIndex = NO;
  fixtureNoBounds = NO;
}

static void checkDeepDomAndExcludedControls(void) {
  fixtureNoMarkerIndex = YES;
  fixtureNoBounds = YES;
  fixtureSetWebText(@"deep text");
  NSString *doc = @"deep web area";
  NSMutableDictionary *nodes = [NSMutableDictionary dictionary];
  nodes[@42] = @{@"AXFocusedUIElement" : doc};
  nodes[@"win"] = @{@"AXRole" : @"AXWindow"};
  nodes[doc] = @{
    @"AXRole" : @"AXWebArea",
    @"AXWindow" : @"win",
    @"AXSelectedTextMarkerRange" : fixtureWebRange(NSMakeRange(0, 0), YES),
  };
  NSString *parent = doc;
  for (int i = 0; i < 18; i++) {
    NSString *group = [NSString stringWithFormat:@"group-%d", i];
    nodes[group] = @{@"AXRole" : @"AXGroup", @"AXParent" : parent, @"AXWindow" : @"win"};
    parent = group;
  }
  NSString *leaf = @"leaf-text";
  nodes[leaf] = @{@"AXRole" : @"AXStaticText", @"AXParent" : parent, @"AXWindow" : @"win"};
  nodeAttributes = nodes;
  hitNode = parent;  // Mouse-down lands on a deeply nested AXGroup container.

  MFTPSelectionPress *before = [MFTPSelectionPress new];
  before.pid = 42;
  snapshotMousePress(42, CGPointMake(2, 5), before);

  // Selection updates on the ancestor AXWebArea 18 levels above.
  nodes[doc] = @{
    @"AXRole" : @"AXWebArea",
    @"AXWindow" : @"win",
    @"AXSelectedTextMarkerRange" : fixtureWebRange(NSMakeRange(0, 9), YES),
  };
  fixtureAlternatePoint = CGPointMake(50, 5);
  fixtureAlternateNode = leaf;
  ReadStatus status;
  assert([fixtureReadWeb(before, SelectByDrag, CGPointMake(2, 5), CGPointMake(50, 5), DBL_MAX,
                         &status) isEqual:@"deep text"]);

  // Excluded interactive controls (and text labels inside buttons) never trigger.
  fixtureAlternateNode = nil;
  for (NSString *role in @[@"AXButton", @"AXImage", @"AXScrollBar", @"AXTab", @"AXSlider"]) {
    nodes[@"excluded"] = @{@"AXRole" : role, @"AXParent" : parent, @"AXWindow" : @"win"};
    hitNode = @"excluded";
    assert(!fixtureReadWeb(before, SelectByDrag, CGPointMake(2, 5), CGPointMake(50, 5), DBL_MAX,
                           &status));
  }
  nodes[@"button-parent"] = @{@"AXRole" : @"AXButton", @"AXParent" : parent, @"AXWindow" : @"win"};
  nodes[@"button-label"] = @{
    @"AXRole" : @"AXStaticText",
    @"AXParent" : @"button-parent",
    @"AXWindow" : @"win",
  };
  hitNode = @"button-label";
  assert(!fixtureReadWeb(before, SelectByDrag, CGPointMake(2, 5), CGPointMake(50, 5), DBL_MAX,
                         &status));

  fixtureNoMarkerIndex = NO;
  fixtureNoBounds = NO;
}

static void checkElectronHiddenTextarea(void) {
  // VS Code / Monaco: visual lines are AXGroup/AXStaticText while the focused
  // hidden AXTextArea holds the actual selection range and text in the same window.
  fixtureNoBounds = YES;
  NSString *textarea = @"monaco-textarea";
  NSString *visualLine = @"monaco-line";
  NSString *sidebar = @"vscode-sidebar";
  NSMutableDictionary *nodes = [@{
    @42 : @{@"AXFocusedUIElement" : textarea},
    @"win" : @{@"AXRole" : @"AXWindow"},
    @"other-win" : @{@"AXRole" : @"AXWindow"},
    visualLine : @{@"AXRole" : @"AXGroup", @"AXWindow" : @"win"},
    sidebar : @{@"AXRole" : @"AXGroup", @"AXWindow" : @"win"},
    @"other-view" : @{@"AXRole" : @"AXGroup", @"AXWindow" : @"other-win"},
    textarea : @{
      @"AXRole" : @"AXTextArea",
      @"AXWindow" : @"win",
      @"AXSelectedTextRange" : axRange(0),
      @"AXSelectedText" : @"",
    },
  } mutableCopy];
  nodeAttributes = nodes;
  hitNode = visualLine;

  MFTPSelectionPress *before = [MFTPSelectionPress new];
  before.pid = 42;
  snapshotMousePress(42, CGPointMake(20, 40), before);

  // 1) Pure AX path: hidden focused AXTextArea exposes selected text after drag.
  nodes[textarea] = @{
    @"AXRole" : @"AXTextArea",
    @"AXWindow" : @"win",
    @"AXSelectedTextRange" : axRange(12),
    @"AXSelectedText" : @"const a = 1;",
  };
  SelectionInput drag = {SelectByDrag, CGPointMake(20, 40), CGPointMake(120, 40), DBL_MAX};
  ReadStatus status;
  id copySource = nil;
  NSString *text = readSelection(42, drag, before, &status, &copySource, NULL);
  assert([text isEqual:@"const a = 1;"] && status == ReadText && !copySource);

  // 2) Copyable path: hidden focused AXTextArea exposes range > 0 but omits AXSelectedText.
  fixtureParameterized = NULL;
  nodes[textarea] = @{
    @"AXRole" : @"AXTextArea",
    @"AXWindow" : @"win",
    @"AXSelectedTextRange" : axRange(12),
  };
  text = readSelection(42, drag, before, &status, &copySource, NULL);
  assert(!text && status == ReadCopyable && [copySource isEqual:textarea]);
  SelectionInput shortDrag = {SelectByShortDrag, drag.origin, CGPointMake(21, 40), DBL_MAX};
  assert(!readSelection(42, shortDrag, before, &status, &copySource, NULL));
  assert(!copySource && status != ReadCopyable);

  // 3) Stale selection while dragging sidebar must be rejected (range did not change).
  hitNode = sidebar;
  MFTPSelectionPress *staleBefore = [MFTPSelectionPress new];
  staleBefore.pid = 42;
  snapshotMousePress(42, CGPointMake(5, 40), staleBefore);
  text = readSelection(42, drag, staleBefore, &status, &copySource, NULL);
  assert(!text && status == ReadEmpty && !copySource);

  // 4) Dragging in a different window must not read focused editor's selection.
  hitNode = @"other-view";
  text = readSelection(42, drag, before, &status, &copySource, NULL);
  assert(!text && !copySource);

  fixtureParameterized = fixtureWebParameter;
  fixtureNoBounds = NO;
}

static void checkWebOversizedSelection(BOOL marker) {
  NSString *doc = @"web document";
  fixtureWebText =
      [@"A" stringByPaddingToLength:selectionLimit + 3 withString:@"b" startingAtIndex:0];
  NSUInteger end = fixtureWebText.length;
  CGPoint from = CGPointMake(4, 5), to = CGPointMake(17, 25);
  MFTPSelectionPress *before = fixturePress(doc, marker, NSMakeRange(0, 0), from);
  fixtureSetWebRange(doc, marker, NSMakeRange(0, end));
  ReadStatus status;
  largestTextRequest = 0;
  assert(!fixtureReadWeb(before, SelectByDrag, from, to, DBL_MAX, &status));
  assert(status == ReadOversized);
  assert(largestTextRequest > 0 && largestTextRequest <= selectionLimit);
  // Bounded prefix containing only punctuation is rejected as non-text.
  fixtureWebText = [[@"" stringByPaddingToLength:end - 1 withString:@"." startingAtIndex:0]
      stringByAppendingString:@"a"];
  assert(!fixtureReadWeb(before, SelectByDrag, from, to, DBL_MAX, &status));
  assert(status != ReadOversized && largestTextRequest <= selectionLimit);
}

static void forbidWebCopy(pid_t pid) { assert(!"web document must not request a copy"); }

static void checkWebAreaSelections(void) {
  pid_t (*savedPid)(void) = frontmostPidProvider;
  pid_t (*savedTargetPid)(CGPoint) = targetPidProvider;
  void (*savedCopy)(pid_t) = copySender;
  frontmostPidProvider = fixtureFrontmostPid;
  targetPidProvider = fixtureTargetPid;
  copySender = forbidWebCopy;
  fixtureParameterized = fixtureWebParameter;
  for (int marker = 0; marker < 2; marker++) {
    checkWebGestures(marker);
    checkShortDrags(marker);
    checkWebOversizedSelection(marker);
  }
  checkChromiumWithoutMarkerIndex();
  checkDeepDomAndExcludedControls();
  checkElectronHiddenTextarea();
  fixtureParameterized = NULL;
  copySender = savedCopy;
  frontmostPidProvider = savedPid;
  targetPidProvider = savedTargetPid;
  nodeAttributes = nil;
  hitNode = nil;
  fixtureFrames = nil;
  fixtureWebText = nil;
}
