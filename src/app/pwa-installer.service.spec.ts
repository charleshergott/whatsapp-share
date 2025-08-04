// import { Injectable } from '@angular/core';
// import { Platform } from '@angular/cdk/platform';

// @Injectable({
//   providedIn: 'root'
// })

// export class PwaInstallerService {

//   private deferredPrompt: any;
//   private isInstallable = false;

//   constructor(private platform: Platform) {
//     this.initInstallPrompt();
//   }

//   private initInstallPrompt(): void {
//     window.addEventListener('beforeinstallprompt', (e: any) => {
//       // Prevent Chrome 67 and earlier from automatically showing the prompt
//       e.preventDefault();
//       // Stash the event so it can be triggered later
//       this.deferredPrompt = e;
//       this.isInstallable = true;
//     });
//   }

//   canInstall(): boolean {
//     return this.isInstallable && this.platform.isBrowser;
//   }

//   async installPwa(): Promise<boolean> {
//     if (!this.deferredPrompt) {
//       console.log('Installation not available');
//       return false;
//     }

//     // Show the install prompt
//     this.deferredPrompt.prompt();

//     // Wait for the user to respond to the prompt
//     const choiceResult = await this.deferredPrompt.userChoice;

//     // Clear the deferredPrompt since it can only be used once
//     this.deferredPrompt = null;
//     this.isInstallable = false;

//     return choiceResult.outcome === 'accepted';
//   }
// }