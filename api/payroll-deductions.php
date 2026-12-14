<?php
  function computeDeductionsBreakdown($gross){
    $gross = max(0.0, floatval($gross));
    if ($gross <= 0.0) {
      return [
        'sss' => 0.0,
        'philhealth' => 0.0,
        'pagibig' => 0.0,
        'provident_fund' => 0.0,
        'tax' => 0.0,
        'total' => 0.0,
      ];
    }
    // SSS: 5% of gross salary
    $sss_initial = round($gross * 0.05, 2);
    // Provident Fund: 10% of SSS amount (deducted from SSS, not added to total)
    $provident_fund = round($sss_initial * 0.10, 2);
    // Net SSS: SSS amount minus provident fund
    $sss = round($sss_initial - $provident_fund, 2);
    // PhilHealth: (clamped(Gross, 10k..100k) * 5%) / 2
    $phBase = min(100000.0, max(10000.0, $gross));
    $philhealth = round($phBase * 0.05 / 2, 2);
    // Pag-IBIG: Gross * 2%
    $pagibig = round($gross * 0.02, 2);
    // Withholding tax (monthly brackets, TRAIN)
    $tax = computeWithholdingTax($gross);
    $total = round($sss + $philhealth + $pagibig + $tax, 2);
    return [
      'sss' => $sss,
      'philhealth' => $philhealth,
      'pagibig' => $pagibig,
      'provident_fund' => $provident_fund,
      'tax' => $tax,
      'total' => $total,
    ];
  }

  /**
   * CALCULATE WITHHOLDING TAX
   * Computes monthly withholding tax using TRAIN law brackets
   * Progressive tax calculation for Philippine tax system
   */
  function computeWithholdingTax($monthly){
    $m = max(0.0, floatval($monthly));
    // Brackets:
    // 0 – 20,833 => 0
    // 20,834 – 33,333 => 20% of excess over 20,833
    // 33,334 – 66,667 => 2,500 + 25% of excess over 33,333
    // 66,668 – 166,667 => 10,833.33 + 30% of excess over 66,667
    // 166,668 – 666,667 => 40,833.33 + 32% of excess over 166,667
    // Over 666,667 => 200,833.33 + 35% of excess over 666,667
    if ($m <= 20833.0) return 0.0;
    if ($m <= 33333.0) return round(($m - 20833.0) * 0.20, 2);
    if ($m <= 66667.0) return round(2500.0 + ($m - 33333.0) * 0.25, 2);
    if ($m <= 166667.0) return round(10833.33 + ($m - 66667.0) * 0.30, 2);
    if ($m <= 666667.0) return round(40833.33 + ($m - 166667.0) * 0.32, 2);
    return round(200833.33 + ($m - 666667.0) * 0.35, 2);
  }
