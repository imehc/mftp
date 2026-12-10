// An in-memory AX provider. Each screen rectangle belongs to one composed
// character. A position in blank space deliberately snaps to the nearest one.
static NSString *fixtureWebText;
static NSDictionary<NSNumber *, NSValue *> *fixtureFrames;
static NSDictionary<NSNumber *, NSValue *> *fixtureCaretFrames;
static BOOL fixtureBoundsOnly, fixtureNoMarkerPosition, fixtureInfiniteCharacterBounds;
static BOOL fixtureNoIndexRange, fixtureRTL;
static BOOL fixtureChangeAfterTextRead;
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
  return CFBridgingRelease(AXTextMarkerCreate(kCFAllocatorDefault,
                                              (const UInt8 *)&offset, sizeof(offset)));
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
  return CFBridgingRelease(AXTextMarkerRangeCreate(kCFAllocatorDefault,
                            (__bridge AXTextMarkerRef)a, (__bridge AXTextMarkerRef)b));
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

static NSRange fixtureClosestCharacter(CGPoint point) {
  CGFloat shortest = CGFLOAT_MAX;
  NSUInteger closest = NSNotFound;
  for (NSNumber *index in fixtureFrames) {
    CGRect rect = fixtureFrames[index].rectValue;
    CGFloat dx = MAX(0, MAX(CGRectGetMinX(rect) - point.x, point.x - CGRectGetMaxX(rect)));
    CGFloat dy = MAX(0, MAX(CGRectGetMinY(rect) - point.y, point.y - CGRectGetMaxY(rect)));
    CGFloat distance = dx * dx + dy * dy;
    if (distance < shortest || (distance == shortest && index.unsignedIntegerValue < closest)) {
      closest = index.unsignedIntegerValue;
      shortest = distance;
    }
  }
  assert(closest != NSNotFound);
  return [fixtureWebText rangeOfComposedCharacterSequenceAtIndex:closest];
}

static void fixtureSetNode(NSString *name, NSDictionary *values) {
  NSMutableDictionary *nodes = [nodeAttributes mutableCopy];
  nodes[name] = values;
  nodeAttributes = nodes;
}

static AXError fixtureWebParameter(AXUIElementRef element, CFStringRef key,
                                   CFTypeRef value, CFTypeRef *out) {
  id result = nil;
  if (CFEqual(key, kAXRangeForPositionParameterizedAttribute) ||
      CFEqual(key, CFSTR("AXTextMarkerForPosition"))) {
    if (fixtureBoundsOnly || (fixtureNoMarkerPosition && CFEqual(key, CFSTR("AXTextMarkerForPosition"))))
      return kAXErrorParameterizedAttributeUnsupported;
    CGPoint point;
    assert(AXValueGetValue((AXValueRef)value, kAXValueCGPointType, &point));
    NSRange nearest = fixtureClosestCharacter(point);
    if (CFEqual(key, kAXRangeForPositionParameterizedAttribute))
      result = fixtureWebRange(nearest, NO);
    else {
      CGRect frame = fixtureFrames[@(nearest.location)].rectValue;
      BOOL before = fixtureRTL ? point.x > CGRectGetMidX(frame) : point.x < CGRectGetMidX(frame);
      NSUInteger caret = before ? nearest.location : NSMaxRange(nearest);
      result = fixtureMarker(caret);
    }
  } else if (CFEqual(key, kAXRangeForIndexParameterizedAttribute)) {
    NSUInteger index = [(__bridge NSNumber *)value unsignedIntegerValue];
    if (!fixtureNoIndexRange && index < fixtureWebText.length)
      result = fixtureWebRange([fixtureWebText rangeOfComposedCharacterSequenceAtIndex:index], NO);
  } else if (CFEqual(key, CFSTR("AXIndexForTextMarker"))) {
    result = @(fixtureMarkerOffset(value));
  } else if (CFEqual(key, CFSTR("AXTextMarkerForIndex"))) {
    NSUInteger index = [(__bridge NSNumber *)value unsignedIntegerValue];
    if (index <= fixtureWebText.length) result = fixtureMarker(index);
  } else if (CFEqual(key, CFSTR("AXNextTextMarkerForTextMarker"))) {
    NSUInteger index = fixtureMarkerOffset(value);
    if (index < fixtureWebText.length)
      result = fixtureMarker(NSMaxRange([fixtureWebText rangeOfComposedCharacterSequenceAtIndex:index]));
  } else if (CFEqual(key, CFSTR("AXPreviousTextMarkerForTextMarker"))) {
    NSUInteger index = fixtureMarkerOffset(value);
    if (index > 0 && index <= fixtureWebText.length)
      result = fixtureMarker([fixtureWebText rangeOfComposedCharacterSequenceAtIndex:index - 1].location);
  } else if (CFEqual(key, kAXStringForRangeParameterizedAttribute) ||
             CFEqual(key, CFSTR("AXStringForTextMarkerRange"))) {
    NSRange range = fixtureWebOffsets(value);
    assert(NSMaxRange(range) <= fixtureWebText.length);
    largestTextRequest = MAX(largestTextRequest, range.length);
    result = [fixtureWebText substringWithRange:range];
    if (fixtureChangeAfterTextRead && range.length == fixtureWebText.length) {
      fixtureChangeAfterTextRead = NO;
      NSString *doc = (__bridge NSString *)element;
      NSMutableDictionary *attrs = [nodeAttributes[doc] mutableCopy];
      BOOL marker = CFEqual(key, CFSTR("AXStringForTextMarkerRange"));
      attrs[marker ? @"AXSelectedTextMarkerRange" : @"AXSelectedTextRange"] =
          fixtureWebRange(NSMakeRange(0, 0), marker);
      fixtureSetNode(doc, attrs);
    }
  } else if (CFEqual(key, kAXBoundsForRangeParameterizedAttribute) ||
             CFEqual(key, CFSTR("AXBoundsForTextMarkerRange"))) {
    NSRange range = fixtureWebOffsets(value);
    NSValue *insertion = range.length ? nil : fixtureCaretFrames[@(range.location)];
    CGRect bounds = insertion ? insertion.rectValue : CGRectNull;
    for (NSNumber *start in fixtureFrames)
      if (NSLocationInRange(start.unsignedIntegerValue, range))
        bounds = CGRectUnion(bounds, fixtureFrames[start].rectValue);
    if (!CGRectIsNull(bounds))
      result = axBounds(fixtureInfiniteCharacterBounds ? CGRectInfinite : bounds);
  } else {
    return kAXErrorParameterizedAttributeUnsupported;
  }
  if (!result) return kAXErrorNoValue;
  *out = CFBridgingRetain(result);
  return kAXErrorSuccess;
}

static void fixtureSetWebRange(NSString *document, BOOL marker, NSRange range) {
  hitNode = document;
  NSMutableDictionary *values = [@{@"AXRole": @"AXWebArea"} mutableCopy];
  if (range.location != NSNotFound) {
    values[marker ? @"AXSelectedTextMarkerRange" : @"AXSelectedTextRange"] =
        fixtureWebRange(range, marker);
    // A collapsed control range may coexist with the document selection.
    if (marker) values[@"AXSelectedTextRange"] = axRange(0);
  }
  nodeAttributes = @{@42: @{@"AXFocusedUIElement": document}, document: values};
}

static MFTPWebPress *fixturePress(NSString *document, BOOL marker, NSRange old, CGPoint origin) {
  fixtureSetWebRange(document, marker, old);
  MFTPWebPress *press = [MFTPWebPress new];
  snapshotWebPress(42, origin, press);
  return press;
}

static NSString *fixtureReadWeb(MFTPWebPress *press, SelectionInputKind kind, CGPoint origin,
                                CGPoint end, NSTimeInterval releasedAt, ReadStatus *status) {
  SelectionInput input = {.kind = kind, .origin = origin, .end = end, .releasedAt = releasedAt};
  id source = @"unset by reader";
  NSString *result = readSelection(42, input, press, status, &source);
  assert(!source && *status != ReadCopyable);
  return result;
}

static void checkWebGestures(BOOL marker) {
  fixtureSetWebText(@"Hi\nwelcome");
  NSString *doc = @"web document";
  NSRange none = NSMakeRange(NSNotFound, 0), all = NSMakeRange(0, fixtureWebText.length);
  CGPoint first = CGPointMake(7, 5), last = CGPointMake(64, 25), gap = CGPointMake(39, 5);
  ReadStatus status;

  for (int reverse = 0; reverse < 2; reverse++) {
    CGPoint from = reverse ? last : first, to = reverse ? first : last;
    MFTPWebPress *before = fixturePress(doc, marker, none, from);
    fixtureSetWebRange(doc, marker, all);
    assert([fixtureReadWeb(before, SelectByDrag, from, to, DBL_MAX, &status) isEqual:fixtureWebText]);
    assert(status == ReadText);
  }

  MFTPWebPress *before = fixturePress(doc, marker, NSMakeRange(0, 0), first);
  fixtureSetWebRange(doc, marker, NSMakeRange(0, 2));
  assert([fixtureReadWeb(before, SelectByDrag, first, CGPointMake(15, 5), DBL_MAX, &status) isEqual:@"Hi"]);
  // A stale snapshot may have observed the release selection.
  assert(!fixtureReadWeb(before, SelectByDrag, first, CGPointMake(15, 5), 0, &status));

  before = fixturePress(doc, marker, all, first);
  fixtureSetWebRange(doc, marker, all);
  assert(!fixtureReadWeb(before, SelectByDrag, first, last, DBL_MAX, &status));
  before = fixturePress(doc, marker, none, gap);
  fixtureSetWebRange(doc, marker, all);
  assert(!fixtureReadWeb(before, SelectByDrag, gap, last, DBL_MAX, &status));
  before = fixturePress(doc, marker, none, first);
  fixtureSetWebRange(doc, marker, all);
  fixtureBoundsOnly = YES;
  assert(!fixtureReadWeb(before, SelectByDrag, first, last, DBL_MAX, &status));
  fixtureBoundsOnly = NO;

  CGPoint middle = CGPointMake(34, 25), leading = CGPointMake(4, 25);
  before = fixturePress(doc, marker, none, middle);
  fixtureSetWebRange(doc, marker, NSMakeRange(3, 7));
  assert([fixtureReadWeb(before, SelectByClicks, middle, middle, DBL_MAX, &status) isEqual:@"welcome"]);
  assert(!fixtureReadWeb(before, SelectByDrag, middle, last, DBL_MAX, &status));

  before = fixturePress(doc, marker, NSMakeRange(3, 2), middle);
  fixtureSetWebRange(doc, marker, NSMakeRange(3, 4));
  assert([fixtureReadWeb(before, SelectByExtension, middle, middle, DBL_MAX, &status) isEqual:@"welc"]);
  before = fixturePress(doc, marker, NSMakeRange(3, 2), leading);
  fixtureSetWebRange(doc, marker, NSMakeRange(3, 4));
  assert(!fixtureReadWeb(before, SelectByExtension, leading, leading, DBL_MAX, &status));
  before = fixturePress(doc, marker, NSMakeRange(5, 2), leading);
  fixtureSetWebRange(doc, marker, NSMakeRange(3, 4));
  assert([fixtureReadWeb(before, SelectByExtension, leading, leading, DBL_MAX, &status) isEqual:@"welc"]);

  before = fixturePress(doc, marker, none, first);
  fixtureSetWebRange(@"different document", marker, all);
  assert(!fixtureReadWeb(before, SelectByDrag, first, last, DBL_MAX, &status));
  fixtureSetWebRange(doc, marker, all);
  nodeAttributes = @{doc: nodeAttributes[doc], @42: @{@"AXFocusedUIElement": @"secret"},
                     @"secret": @{@"AXSubrole": (__bridge NSString *)kAXSecureTextFieldSubrole}};
  assert(!fixtureReadWeb(before, SelectByDrag, first, last, DBL_MAX, &status));
}

static void checkWebCharacterEvidence(BOOL marker) {
  NSString *doc = @"web document";
  fixtureSetWebText(@"e\u0301x\uFFFC");
  NSRange all = NSMakeRange(0, fixtureWebText.length);
  fixtureSetWebRange(doc, marker, all);
  AXUIElementRef element = (__bridge AXUIElementRef)doc;
  CFRange selected;
  assert(webSelectionOffsets(element, fixtureWebRange(all, marker), marker, &selected));
  assert(webSelectionHit(element, selected, marker, CGPointMake(8, 5)) == (WebHitInside | WebHitStart));
  assert(webSelectionHit(element, selected, marker, CGPointMake(16, 5)) == WebHitInside);
  assert(!webSelectionHit(element, selected, marker, CGPointMake(25, 5)));
  fixtureInfiniteCharacterBounds = YES;
  assert(!webSelectionHit(element, selected, marker, CGPointMake(-20, 5)));
  fixtureInfiniteCharacterBounds = NO;

  fixtureSetWebText(@"A B");
  CGPoint space = CGPointMake(15, 5);
  MFTPWebPress *before = fixturePress(doc, marker, NSMakeRange(0, 0), space);
  fixtureSetWebRange(doc, marker, NSMakeRange(0, 3));
  ReadStatus status;
  assert(!fixtureReadWeb(before, SelectByClicks, space, space, DBL_MAX, &status));

  fixtureSetWebText(@"\uFE0Fa");
  assert(!webSelectionHit(element, CFRangeMake(0, 2), marker, CGPointMake(5, 5)));
  // In right-to-left text the logical start can be the rightmost glyph.
  fixtureSetWebText(@"אב");
  fixtureFrames = @{@0: [NSValue valueWithRect:NSMakeRect(10, 0, 10, 10)],
                    @1: [NSValue valueWithRect:NSMakeRect(0, 0, 10, 10)]};
  CGPoint right = CGPointMake(17, 5), left = CGPointMake(4, 5);
  before = fixturePress(doc, marker, NSMakeRange(0, 0), right);
  fixtureSetWebRange(doc, marker, NSMakeRange(0, 2));
  assert([fixtureReadWeb(before, SelectByDrag, right, left, DBL_MAX, &status) isEqual:@"אב"]);
}

static void checkWebReleaseTarget(BOOL marker) {
  NSString *doc = @"origin document", *child = @"release hit";
  fixtureSetWebText(@"Hi");
  CGPoint origin = CGPointMake(6, 5), end = CGPointMake(16, 5);
  NSRange full = NSMakeRange(0, 2);
  MFTPWebPress *before = fixturePress(doc, marker, NSMakeRange(0, 0), origin);
  fixtureSetWebRange(doc, marker, full);
  fixtureAlternatePoint = end;
  fixtureAlternateNode = child;
  ReadStatus status;
  fixtureSetNode(child, @{@"AXRole": @"AXStaticText", @"AXParent": doc});
  assert([fixtureReadWeb(before, SelectByDrag, origin, end, DBL_MAX, &status) isEqual:@"Hi"]);
  for (NSString *role in @[@"AXWebArea", @"AXImage", @"AXButton"]) {
    fixtureSetNode(child, @{@"AXRole": role, @"AXParent": doc});
    assert(!fixtureReadWeb(before, SelectByDrag, origin, end, DBL_MAX, &status));
  }
  fixtureAlternateNode = nil;
  fixtureChangeAfterTextRead = YES;
  assert(!fixtureReadWeb(before, SelectByDrag, origin, end, DBL_MAX, &status));
  assert(!fixtureChangeAfterTextRead);

  // A busy provider did not confirm that the page had an empty selection.
  fixtureRangesBusy = YES;
  before = fixturePress(doc, marker, NSMakeRange(0, 0), origin);
  fixtureRangesBusy = NO;
  fixtureSetWebRange(doc, marker, full);
  assert(!fixtureReadWeb(before, SelectByDrag, origin, end, DBL_MAX, &status));
}

static void checkWebRoundedBoundaries(BOOL marker) {
  NSString *doc = @"web document";
  AXUIElementRef element = (__bridge AXUIElementRef)doc;
  // The press lands on the second half of a, release on the first half of e.
  // Only bcd is selected; neither outside glyph counts as a double-click hit.
  fixtureSetWebText(@"abcde");
  NSRange span = NSMakeRange(1, 3);
  CFRange selected = CFRangeMake(1, 3);
  CGPoint start = CGPointMake(8, 5), end = CGPointMake(42, 5);
  for (int caretOnly = 0; caretOnly < (marker ? 1 : 2); caretOnly++) {
    fixtureNoIndexRange = caretOnly;
    fixtureCaretFrames = caretOnly ? @{
      @1: [NSValue valueWithRect:NSMakeRect(10, 0, 0, 10)],
      @4: [NSValue valueWithRect:NSMakeRect(39.5, 0, 1, 10)],
    } : nil;
    assert(webSelectionHit(element, selected, marker, start) == WebHitStart);
    assert(webSelectionHit(element, selected, marker, end) == WebHitEnd);
    assert(!webSelectionHit(element, selected, marker, CGPointMake(2, 5)));
    assert(!webSelectionHit(element, selected, marker, CGPointMake(48, 5)));
    assert(!webSelectionHit(element, selected, marker, CGPointMake(42, 14)));
    ReadStatus status;
    for (int reverse = 0; reverse < 2; reverse++) {
      CGPoint from = reverse ? end : start, to = reverse ? start : end;
      MFTPWebPress *before = fixturePress(doc, marker, NSMakeRange(0, 0), from);
      fixtureSetWebRange(doc, marker, span);
      assert([fixtureReadWeb(before, SelectByDrag, from, to, DBL_MAX, &status) isEqual:@"bcd"]);
      assert(!fixtureReadWeb(before, SelectByClicks, from, from, DBL_MAX, &status));
    }
  }
  fixtureCaretFrames = nil;
  fixtureNoIndexRange = YES;
  if (!marker) assert(!webSelectionHit(element, selected, NO, start));
  fixtureNoIndexRange = NO;

  for (NSString *string in @[@"a bcde", @"a\uFFFCbcde", @"a\nbcde"]) {
    fixtureSetWebText(string);
    assert(!webSelectionHit(element, CFRangeMake(2, 3), marker, CGPointMake(18, 5)));
  }
  fixtureSetWebText(@"e\u0301bc");
  assert(webSelectionHit(element, CFRangeMake(2, 2), marker, start) == WebHitStart);

  fixtureSetWebText(@"אבגדה");
  fixtureRTL = YES;
  NSMutableDictionary *rtl = [NSMutableDictionary dictionary];
  for (NSInteger i = 0; i < 5; i++)
    rtl[@(i)] = [NSValue valueWithRect:NSMakeRect(10 * (4 - i), 0, 10, 10)];
  fixtureFrames = rtl;
  assert(webSelectionHit(element, selected, marker, CGPointMake(42, 5)) == WebHitStart);
  assert(webSelectionHit(element, selected, marker, CGPointMake(8, 5)) == WebHitEnd);
  assert(!webSelectionHit(element, selected, marker, CGPointMake(48, 5)));
  fixtureRTL = NO;
}

static void checkWebRangeAgreement(void) {
  NSString *doc = @"mixed range provider";
  fixtureSetWebText(@"hello");
  NSRange full = NSMakeRange(0, 5);
  CGPoint first = CGPointMake(6, 5), last = CGPointMake(46, 5);
  MFTPWebPress *before = fixturePress(doc, YES, NSMakeRange(0, 0), first);
  fixtureSetWebRange(doc, YES, full);
  NSMutableDictionary *values = [nodeAttributes[doc] mutableCopy];
  values[@"AXSelectedTextRange"] = fixtureWebRange(full, NO);
  fixtureSetNode(doc, values);
  fixtureNoMarkerPosition = YES;
  ReadStatus status;
  assert([fixtureReadWeb(before, SelectByDrag, first, last, DBL_MAX, &status) isEqual:@"hello"]);
  // The second AX representation can arrive after release while the ordinary
  // baseline was timely. Only the latter can prove that this gesture changed it.
  before.marker = (WebRange){YES, CFRangeMake(0, 5), before.plain.sampledAt + 1};
  assert([fixtureReadWeb(before, SelectByDrag, first, last, before.plain.sampledAt, &status) isEqual:@"hello"]);
  // The caret/position APIs for ordinary text describe the wrong selection.
  values[@"AXSelectedTextMarkerRange"] = fixtureWebRange(NSMakeRange(0, 3), YES);
  assert(!fixtureReadWeb(before, SelectByDrag, first, last, DBL_MAX, &status));
  fixtureNoMarkerPosition = NO;
}

static void checkWebOversizedSelection(BOOL marker) {
  NSString *doc = @"web document";
  fixtureWebText = [@"A" stringByPaddingToLength:selectionLimit + 3 withString:@"b" startingAtIndex:0];
  NSUInteger end = fixtureWebText.length;
  // Only the press/release glyphs need screen geometry for this large range.
  fixtureFrames = @{@0: [NSValue valueWithRect:NSMakeRect(0, 0, 10, 10)],
                    @(end - 1): [NSValue valueWithRect:NSMakeRect(10, 20, 10, 10)]};
  CGPoint from = CGPointMake(4, 5), to = CGPointMake(17, 25);
  MFTPWebPress *before = fixturePress(doc, marker, NSMakeRange(0, 0), from);
  fixtureSetWebRange(doc, marker, NSMakeRange(0, end));
  ReadStatus status;
  largestTextRequest = 0;
  assert(!fixtureReadWeb(before, SelectByDrag, from, to, DBL_MAX, &status));
  assert(status == ReadOversized);
  assert(largestTextRequest > 0 && largestTextRequest <= selectionLimit);
  // The far end contains a letter, but the bounded prefix only confirms punctuation.
  fixtureWebText = [[@"" stringByPaddingToLength:end - 1 withString:@"." startingAtIndex:0]
      stringByAppendingString:@"a"];
  assert(!fixtureReadWeb(before, SelectByDrag, from, to, DBL_MAX, &status));
  assert(status != ReadOversized && largestTextRequest <= selectionLimit);
}

static void forbidWebCopy(pid_t pid) { assert(!"web document must not request a copy"); }

static void checkWebAreaSelections(void) {
  pid_t (*savedPid)(void) = frontmostPidProvider;
  void (*savedCopy)(pid_t) = copySender;
  frontmostPidProvider = fixtureFrontmostPid;
  copySender = forbidWebCopy;
  fixtureParameterized = fixtureWebParameter;
  for (int marker = 0; marker < 2; marker++) {
    checkWebGestures(marker);
    checkWebCharacterEvidence(marker);
    checkWebRoundedBoundaries(marker);
    checkWebReleaseTarget(marker);
    checkWebOversizedSelection(marker);
  }
  checkWebRangeAgreement();
  fixtureParameterized = NULL;
  copySender = savedCopy;
  frontmostPidProvider = savedPid;
  nodeAttributes = nil;
  hitNode = nil;
  fixtureFrames = nil;
  fixtureWebText = nil;
}
