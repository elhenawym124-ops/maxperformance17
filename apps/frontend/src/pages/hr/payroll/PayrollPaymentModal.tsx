import React from 'react';
import { motion } from 'framer-motion';
import {
  CreditCard, Landmark, Wallet, Zap, CheckCircle
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '../../../components/ui/dialog';
import { Button } from '../../../components/ui/button';
import { PaymentMethod } from './types';

interface PayrollPaymentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  paymentMethod: PaymentMethod;
  setPaymentMethod: (method: PaymentMethod) => void;
  paying: boolean;
  onConfirmPayment: () => void;
}

export const PayrollPaymentModal: React.FC<PayrollPaymentModalProps> = ({
  open,
  onOpenChange,
  paymentMethod,
  setPaymentMethod,
  paying,
  onConfirmPayment,
}) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md overflow-hidden p-0 rounded-xl border-none shadow-2xl">
        <div className="relative bg-white dark:bg-muted">
          {/* Header */}
          <div className="p-6 pb-2">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-primary/10 dark:bg-primary/10 rounded-lg text-primary dark:text-primary">
                <CreditCard className="h-6 w-6" />
              </div>
              <DialogTitle className="text-xl font-bold dark:text-white">بيانات الدفع</DialogTitle>
            </div>
          </div>

          <div className="p-6 pt-4 space-y-6">
            {/* Payment Methods Tabs */}
            <div className="flex gap-2 p-1 bg-muted dark:bg-muted rounded-xl">
              {[
                { id: 'bank_transfer', label: 'تحويل بنكي', icon: Landmark },
                { id: 'cash', label: 'نقدي / كاش', icon: Wallet },
                { id: 'e_wallet', label: 'محفظة', icon: Zap }
              ].map(method => (
                <button
                  key={method.id}
                  onClick={() => setPaymentMethod(method.id as PaymentMethod)}
                  className={`flex-1 flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-medium transition-all ${paymentMethod === method.id
                    ? 'bg-white dark:bg-muted shadow text-primary dark:text-primary'
                    : 'text-muted-foreground hover:text-foreground dark:text-muted-foreground dark:hover:text-muted-foreground'
                    }`}
                >
                  <method.icon className="h-4 w-4" />
                  {method.label}
                </button>
              ))}
            </div>

            {/* Payment Method Details */}
            {paymentMethod === 'bank_transfer' && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-4"
              >
                <div className="border border-border hover:border-primary transition-colors dark:border-border flex justify-between items-center rounded-xl p-5 bg-white dark:bg-muted shadow-sm">
                  <div className="space-y-1 text-right">
                    <p className="text-muted-foreground text-xs font-semibold mb-2">المسار البنكي</p>
                    <p className="text-foreground dark:text-white font-bold text-lg">البنك الوطني</p>
                    <p className="text-muted-foreground text-sm">حساب نشط - جاري</p>
                  </div>
                  <div className="h-16 w-16 rounded-xl bg-primary/10 dark:bg-primary/20 flex justify-center items-center shadow-sm">
                    <span className="text-primary dark:text-primary font-bold tracking-tight text-4xl italic">B</span>
                  </div>
                </div>

                <div className="border border-border hover:border-primary transition-colors dark:border-border rounded-xl p-5 bg-white dark:bg-muted shadow-sm text-right">
                  <p className="text-muted-foreground text-xs font-semibold mb-3">رقم الحساب الدولي</p>
                  <p className="text-foreground dark:text-white font-bold tracking-widest text-lg md:text-xl text-center font-mono tabular-nums" dir="ltr">
                    ...0003 4827 1019 3828
                  </p>
                </div>

                <div className="pt-2">
                  <div className="flex justify-between items-end mb-2">
                    <span className="text-success font-bold text-sm tabular-nums">0.0%</span>
                    <span className="text-sm font-bold text-muted-foreground">تنمية التحفيز الشهري</span>
                  </div>
                  <div className="h-2.5 bg-muted dark:bg-muted rounded-full w-full overflow-hidden">
                    <div className="h-full bg-success w-[0%]"></div>
                  </div>
                </div>
              </motion.div>
            )}

            {paymentMethod === 'cash' && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="border border-border dark:border-border rounded-xl p-8 bg-muted dark:bg-muted flex flex-col items-center justify-center text-center space-y-4"
              >
                <div className="h-20 w-20 bg-success/10 dark:bg-success/20 text-success rounded-full flex items-center justify-center">
                  <Wallet className="h-10 w-10" />
                </div>
                <div>
                  <p className="font-bold text-xl dark:text-white">الدفع النقدي مباشرة</p>
                  <p className="text-muted-foreground mt-2">سيتم تسليم الراتب يداً بيد للموظف أو تحويله للخزنة الرئيسية.</p>
                </div>
              </motion.div>
            )}

            {paymentMethod === 'e_wallet' && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="border border-border dark:border-border rounded-xl p-8 bg-muted dark:bg-muted flex flex-col items-center justify-center text-center space-y-4"
              >
                <div className="h-16 w-16 bg-primary/10 border border-primary/20 text-primary rounded-full flex items-center justify-center">
                  <Zap className="h-8 w-8" />
                </div>
                <div>
                  <p className="font-bold text-xl dark:text-white">تحويل المحفظة الإلكترونية</p>
                  <p className="text-muted-foreground mt-2">يتم التحويل الفوري لرقم المحفظة المسجل بملف الموظف بالشركة.</p>
                </div>
              </motion.div>
            )}
          </div>

          {/* Footer Controls */}
          <div className="p-6 border-t border-border dark:border-border bg-muted dark:bg-muted flex flex-row-reverse justify-start gap-4">
            <Button
              onClick={onConfirmPayment}
              disabled={paying}
              className="bg-primary hover:bg-primary text-white min-w-[140px] shadow-md shadow-primary/20"
            >
              {paying ? (
                <>
                  <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white ms-2"></div>
                  جاري التنفيذ...
                </>
              ) : (
                <>
                  <CheckCircle className="ms-2 h-5 w-5" />
                  تأكيد الصرف
                </>
              )}
            </Button>
            <Button variant="outline" onClick={() => onOpenChange(false)} className="text-muted-foreground hover:text-foreground dark:text-muted-foreground">
              إلغاء التغييرات
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
