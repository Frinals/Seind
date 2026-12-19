import { ReactNode } from 'react';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerTrigger } from './ui/drawer';

interface BottomSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactNode;
  title: string;
  children: ReactNode;
}

export function BottomSheet({ open, onOpenChange, trigger, title, children }: BottomSheetProps) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerTrigger asChild>{trigger}</DrawerTrigger>
      <DrawerContent className="rounded-t-3xl">
        <div className="mx-auto h-full w-full max-w-lg">
          <DrawerHeader className="pb-2">
            <DrawerTitle className="text-center">{title}</DrawerTitle>
          </DrawerHeader>
          <div className="max-h-[65vh] overflow-hidden px-2 pb-6">{children}</div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
