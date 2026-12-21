// Exercise the native key sequence and asynchronous reader without a system event tap.
static unsigned keyboardOffers;
static unsigned keyboardDismissals;
static unsigned keyboardPendingDismissals;
static NSString *lastKeyboardText;

static NSPasteboard *forbidKeyboardPasteboard(void) {
  assert(!"keyboard extension must not access the pasteboard");
  return nil;
}

static void onKeyboardOffer(int action, const char *text) {
  if (action == Dismiss || action == DismissPending) {
    keyboardDismissals++;
    if (action == DismissPending)
      keyboardPendingDismissals++;
    return;
  }
  assert(action == KeyboardSelected && text);
  keyboardOffers++;
  lastKeyboardText = @(text);
}

static void fixtureKey(NSEventType type, unsigned short code, NSEventModifierFlags flags,
                       BOOL repeat) {
  NSString *characters = code == kVK_ANSI_A ? @"a" : @"";
  NSEvent *event = [NSEvent keyEventWithType:type location:NSZeroPoint modifierFlags:flags
      timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:0 context:nil
      characters:characters charactersIgnoringModifiers:characters isARepeat:repeat keyCode:code];
  handleSelectionKey(event, 42, nil, nil, NSMakePoint(120, 90));
}

static void fixtureShiftDown(void) {
  forbidSelectedText = YES;
  fixtureKey(NSEventTypeFlagsChanged, kVK_Shift, NSEventModifierFlagShift, NO);
  dispatch_sync(reader, ^{});
  forbidSelectedText = NO;
}

static void fixtureShiftUp(void) {
  fixtureKey(NSEventTypeFlagsChanged, kVK_Shift, 0, NO);
}

static void waitForKeyboardRead(void) {
  NSTimeInterval limit = NSProcessInfo.processInfo.systemUptime + 3;
  while (pendingRead && NSProcessInfo.processInfo.systemUptime < limit)
    CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.01, false);
  assert(!pendingRead);
}

static void checkKeyboardExtension(void) {
  pid_t (*originalPid)(void) = frontmostPidProvider;
  NSPasteboard *(*originalPasteboard)(void) = pasteboardProvider;
  void (*originalCopy)(pid_t) = copySender;
  frontmostPidProvider = fixtureFrontmostPid;
  pasteboardProvider = forbidKeyboardPasteboard;
  copySender = forbidWebCopy;
  fixtureParameterized = fixtureWebParameter;
  fixtureNoBounds = YES;
  callback = onKeyboardOffer;
  reader = dispatch_queue_create("fixture.keyboard.selection", DISPATCH_QUEUE_SERIAL);
  enabled = YES;
  const NSEventModifierFlags shift = NSEventModifierFlagShift;
  const NSEventModifierFlags command = NSEventModifierFlagCommand;
  const NSEventModifierFlags option = NSEventModifierFlagOption;
  const unsigned short keys[] = {kVK_LeftArrow, kVK_RightArrow, kVK_UpArrow, kVK_DownArrow,
                                 kVK_Home, kVK_End, kVK_PageUp, kVK_PageDown};
  NSString *doc = @"keyboard selection";
  fixtureSetWebText(@"hello world");
  for (unsigned i = 0; i < sizeof(keys) / sizeof(*keys); i++) {
    unsigned short key = keys[i];
    NSEventModifierFlags flags = shift | (i % 3 == 0 ? command : i % 3 == 1 ? option : 0);
    fixtureSetWebRange(doc, i % 2, NSMakeRange(0, 0));
    fixtureShiftDown();
    fixtureKey(NSEventTypeKeyDown, key, flags, NO);
    fixtureKey(NSEventTypeKeyDown, key, flags, YES);
    assert(!pendingRead);
    fixtureSetWebRange(doc, i % 2, NSMakeRange(0, 5));
    if (i % 2)
      fixtureShiftUp();
    fixtureKey(NSEventTypeKeyUp, key, i % 2 ? 0 : flags, NO);
    if (!(i % 2))
      fixtureShiftUp();
    waitForKeyboardRead();
    assert(keyboardOffers == i + 1 && [lastKeyboardText isEqual:@"hello"]);
    assert(NSEqualPoints(anchor, NSMakePoint(120, 90)));
  }

  // Keep Shift held, shrink, collapse, reselect and then leave the selection unchanged.
  unsigned count = keyboardOffers;
  fixtureShiftDown();
  for (NSNumber *length in @[@2, @0, @2, @2]) {
    fixtureKey(NSEventTypeKeyDown, kVK_LeftArrow, shift, NO);
    fixtureSetWebRange(doc, YES, NSMakeRange(0, length.unsignedIntegerValue));
    fixtureKey(NSEventTypeKeyUp, kVK_LeftArrow, shift, NO);
    waitForKeyboardRead();
  }
  fixtureShiftUp();
  assert(keyboardOffers == count + 2 && [lastKeyboardText isEqual:@"he"]);

  // Another navigation key invalidates the old read, even before its callback arrives.
  count = keyboardOffers;
  fixtureShiftDown();
  fixtureKey(NSEventTypeKeyDown, kVK_RightArrow, shift, NO);
  fixtureSetWebRange(doc, YES, NSMakeRange(0, 3));
  fixtureKey(NSEventTypeKeyUp, kVK_RightArrow, shift, NO);
  dispatch_block_t old = pendingRead;
  fixtureKey(NSEventTypeKeyDown, kVK_RightArrow, shift, NO);
  assert(old && dispatch_block_testcancel(old));
  fixtureSetWebRange(doc, YES, NSMakeRange(0, 4));
  fixtureShiftUp();
  waitForKeyboardRead();
  count++;
  assert(keyboardOffers == count && [lastKeyboardText isEqual:@"hell"]);

  // The reader may finish while the main thread is still processing the next chord.
  // A discarded result must not become that chord's baseline.
  fixtureShiftDown();
  fixtureKey(NSEventTypeKeyDown, kVK_RightArrow, shift, NO);
  fixtureSetWebRange(doc, YES, NSMakeRange(0, 5));
  fixtureKey(NSEventTypeKeyUp, kVK_RightArrow, shift, NO);
  dispatch_time_t deadline = dispatch_time(DISPATCH_TIME_NOW, 2 * NSEC_PER_SEC);
  assert(pendingRead && dispatch_block_wait(pendingRead, deadline) == 0);
  fixtureKey(NSEventTypeKeyDown, kVK_RightArrow, shift, NO);
  fixtureShiftUp();
  waitForKeyboardRead();
  count++;
  assert(keyboardOffers == count && [lastKeyboardText isEqual:@"hello"]);

  // Copy leaves the selection intact. Ordinary navigation collapses it and removes the icon.
  unsigned dismissed = keyboardDismissals;
  fixtureKey(NSEventTypeKeyDown, kVK_ANSI_C, command, NO);
  assert(keyboardDismissals == dismissed);
  fixtureKey(NSEventTypeKeyDown, kVK_LeftArrow, 0, NO);
  fixtureKey(NSEventTypeKeyDown, kVK_LeftArrow, 0, YES);
  assert(keyboardDismissals == dismissed + 1);

  // Typing with Shift, ordinary arrows, system shortcuts and unpaired releases are ignored.
  fixtureShiftDown();
  fixtureKey(NSEventTypeKeyDown, kVK_ANSI_A, shift, NO);
  fixtureShiftUp();
  fixtureKey(NSEventTypeKeyDown, kVK_RightArrow, 0, NO);
  fixtureKey(NSEventTypeKeyUp, kVK_RightArrow, shift, NO);
  fixtureShiftDown();
  fixtureKey(NSEventTypeKeyDown, kVK_RightArrow, shift | NSEventModifierFlagControl, NO);
  fixtureShiftUp();
  assert(!pendingRead && keyboardOffers == count);

  // Changing focus, secure fields, empty text and ranges without readable text cannot offer.
  for (NSString *scenario in @[@"focus", @"password", @"blank", @"copyOnly", @"stale"]) {
    fixtureParameterized = NULL;
    nodeAttributes = @{@42: @{@"AXFocusedUIElement": doc},
                       doc: @{@"AXRole": @"AXTextArea", @"AXSelectedTextRange": axRange(0)}};
    fixtureShiftDown();
    fixtureKey(NSEventTypeKeyDown, kVK_RightArrow, shift, NO);
    NSString *focus = [scenario isEqual:@"focus"] ? @"other" : doc;
    NSMutableDictionary *editor = [@{@"AXRole": @"AXTextArea", @"AXSelectedTextRange": axRange(1),
                                      @"AXSelectedText": @"x"} mutableCopy];
    if ([scenario isEqual:@"password"])
      editor[@"AXSubrole"] = @"AXSecureTextField";
    if ([scenario isEqual:@"blank"])
      editor[@"AXSelectedText"] = @" ";
    if ([scenario isEqual:@"copyOnly"])
      [editor removeObjectForKey:@"AXSelectedText"];
    if ([scenario isEqual:@"stale"])
      editor[@"AXSelectedTextRange"] = axRange(0);
    nodeAttributes = @{@42: @{@"AXFocusedUIElement": focus}, focus: editor};
    fixtureShiftUp();
    waitForKeyboardRead();
    assert(keyboardOffers == count);
  }

  fixtureParameterized = fixtureWebParameter;
  fixtureSetWebRange(doc, YES, NSMakeRange(0, 0));
  fixtureShiftDown();
  fixtureKey(NSEventTypeKeyDown, kVK_RightArrow, shift, NO);
  fixtureSetWebRange(doc, YES, NSMakeRange(0, 5));
  fixtureShiftUp();
  fixtureKey(NSEventTypeKeyDown, kVK_LeftArrow, 0, NO);
  assert(!pendingRead && keyboardOffers == count);
  fixtureKey(NSEventTypeKeyDown, kVK_ANSI_A, command, NO);
  waitForKeyboardRead();
  assert(keyboardOffers == count + 1 && [lastKeyboardText isEqual:@"hello"]);

  // A pinned translation stays put while the pending icon follows the new selected range.
  fixtureParameterized = NULL;
  NSPoint original = anchor;
  mftp_selection_set_pinned(true);
  nodeAttributes = @{@42: @{@"AXFocusedUIElement": doc},
                     doc: @{@"AXRole": @"AXTextArea", @"AXSelectedTextRange": axRange(0)}};
  fixtureShiftDown();
  fixtureKey(NSEventTypeKeyDown, kVK_UpArrow, shift | command, NO);
  fixtureSetNode(doc, @{@"AXRole": @"AXTextArea", @"AXSelectedTextRange": axRange(2),
                        @"AXSelectedText": @"测试", @"AXBoundsForRange": axBounds(CGRectMake(35, 24, 16, 10))});
  fixtureShiftUp();
  waitForKeyboardRead();
  assert(keyboardOffers == count + 2 && [lastKeyboardText isEqual:@"测试"]);
  assert(NSEqualPoints(anchor, original));
  assert(NSEqualPoints(pendingAnchor, screenPoint(CGPointMake(35, 34))));
  unsigned pending = keyboardPendingDismissals;
  fixtureKey(NSEventTypeKeyDown, kVK_Escape, 0, NO);
  assert(panelPinned && keyboardPendingDismissals == pending + 1);
  mftp_selection_set_pinned(false);

  cancelSelectionRead();
  enabled = NO;
  reader = nil;
  callback = NULL;
  frontmostPidProvider = originalPid;
  pasteboardProvider = originalPasteboard;
  copySender = originalCopy;
  fixtureParameterized = NULL;
  fixtureNoBounds = NO;
  nodeAttributes = nil;
  hitNode = nil;
  fixtureFrames = nil;
  fixtureWebText = nil;
  lastKeyboardText = nil;
}
