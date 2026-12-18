#import <UIKit/UIKit.h>

extern int run_benchmark(void);

@interface BenchDelegate : UIResponder <UIApplicationDelegate>
@end
@implementation BenchDelegate
@end

@interface BenchSceneDelegate : UIResponder <UIWindowSceneDelegate>
@property(nonatomic, strong) UIWindow *window;
@end

@implementation BenchSceneDelegate
- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session
      options:(UISceneConnectionOptions *)options {
    UIViewController *controller = [UIViewController new];
    controller.view.backgroundColor = UIColor.systemBackgroundColor;
    UIActivityIndicatorView *spinner = [[UIActivityIndicatorView alloc]
        initWithActivityIndicatorStyle:UIActivityIndicatorViewStyleLarge];
    spinner.center = controller.view.center;
    [controller.view addSubview:spinner];
    [spinner startAnimating];
    self.window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
    self.window.rootViewController = controller;
    [self.window makeKeyAndVisible];
    UIApplication.sharedApplication.idleTimerDisabled = YES;
    printf("iOS %s, thermal=%ld\n", UIDevice.currentDevice.systemVersion.UTF8String,
           (long)NSProcessInfo.processInfo.thermalState);
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
        @autoreleasepool {
            int status = run_benchmark();
            printf("status=%d thermal=%ld\n", status, (long)NSProcessInfo.processInfo.thermalState);
            fflush(NULL);
            exit(status);
        }
    });
}
@end

int main(int argc, char **argv) {
    @autoreleasepool {
        return UIApplicationMain(argc, argv, nil, NSStringFromClass(BenchDelegate.class));
    }
}
