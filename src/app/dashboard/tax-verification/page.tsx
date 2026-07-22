import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TaxVerifierForm } from "@/components/tax-verifier-form";
import { Toaster } from "@/components/ui/toaster";
import { WithholdingTaxCalculator } from "@/components/withholding-tax-calculator";
import { TaxBracketTable } from "@/components/tax-bracket-table";

export default function TaxVerificationPage() {
    return (
        <div>
            <Tabs defaultValue="verification">
                <TabsList className="mb-4 h-auto flex-wrap justify-start">
                    <TabsTrigger value="verification">Tax Calculation Verification</TabsTrigger>
                    <TabsTrigger value="calculator">Withholding Tax Calculator</TabsTrigger>
                    <TabsTrigger value="tax-bracket">Tax Bracket</TabsTrigger>
                </TabsList>
                <TabsContent value="verification">
                    <TaxVerifierForm />
                </TabsContent>
                <TabsContent value="calculator">
                    <WithholdingTaxCalculator />
                </TabsContent>
                <TabsContent value="tax-bracket">
                    <TaxBracketTable />
                </TabsContent>
            </Tabs>
            <Toaster />
        </div>
    )
}
