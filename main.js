function run_analysis () {
    // const files = csvFile.files;
    // const csv_array = []
    //  Object.keys(files).forEach(i => {
    //    const file = files[i];
    //    const reader = new FileReader();
    //    reader.onload = (e) => {
    //    const text = e.target.result
    //    csv_array.push(text)
    // };
    // reader.readAsText(file);
    // window.files = csv_array
    // window.excel_file = csvFile.files
//    })
   run_python();
}

async function run_python() {
    

    let pyodide = await loadPyodide();
    await pyodide.loadPackage(["pandas", "micropip"]);

    await pyodide.runPythonAsync(` 
    import pyodide_js
    import pyodide

    import micropip
    await micropip.install('send-validator-be')
    # import xml.etree.ElementTree as ET

    from send_validator_be import example
    import js
    import json
    import io

    import warnings
    from pandas.core.common import SettingWithCopyWarning

    warnings.simplefilter(action="ignore", category=SettingWithCopyWarning)

    input_type = None

    from js import num

    output = example.add_one(int(num))
    js.alert(output)

    



    `)
    
}

