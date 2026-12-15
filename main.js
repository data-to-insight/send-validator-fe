function run_analysis () {
    const xml = xmlFile.files;
    const xml_array = []
     Object.keys(xml).forEach(i => {
       const file = xml[i];
       const reader = new FileReader();
       reader.onload = (e) => {
       const text = e.target.result
       xml_array.push(text)
    };
    reader.readAsText(file);
    window.files = xml_array
    window.xml_file = xmlFile.files
   })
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
    import xml.etree.ElementTree as ET

    from send_validator_be import example
    import js
    import json
    import io
    import pandas as pd
    import numpy as np

    import warnings
    from pandas.core.common import SettingWithCopyWarning

    warnings.simplefilter(action="ignore", category=SettingWithCopyWarning)

    input_type = None

    from js import files, xml_file

    # if len(files) == 1:
    #    js.alert("A file has been received")

    def get_values(xml_elements, table_dict: dict, xml_block):
        """Used to find all values in XML elements/messages to return dicts ready to convert to dfs."""
        for element in xml_elements:
            try:
                table_dict[element] = xml_block.find(element).text
            except:
                table_dict[element] = pd.NA
        return table_dict


    class XMLtoDF:
        """Uses Element Tree to read in the XML as tables, flattened when needed. If children have
        multiple of a message, it will appear on multiple rows, which will need to be sliced appropriately for different charts/calculations.
        """

        header = pd.DataFrame(columns=["Collection", "Year", "ReferenceDate"])

        # columns and info can be found:
        # https://assets.publishing.service.gov.uk/media/6937018aa6fc97b81e5743a7/Special_educational_needs_survey_guide_2026.pdf
        persons = pd.DataFrame(
            columns=[
                "Surname",
                "Forename",
                "PersonBirthDate",
                "Sex",
                "Ethnicity",
                "PostCode",
                "UPN",
                "UniqueLearnerNumber",
                "UPNunknown",
            ]
        )

        requests = pd.DataFrame(
            columns=[
                "ReceivedDate",
                "RequestSource",
                "RYA",
                "RequestOutcomeDate",
                "RequestOutcome",
                "RequestMediation",
                "RequestTribunal",
                "Exported",
            ]
        )

        assessments = pd.DataFrame(
            columns=[
                "AssessmentOutcome",
                "AssessmentOutcomeDate",
                "AssessmentMediation",
                "AssessmentTribunal",
                "OtherMediation",
                "OtherTribunal",
                "Week20",
            ]
        )

        named_plan = pd.DataFrame(
            columns=[
                "StartDate",
                "URN",
                "UKPRN",
                "SENSetting",
                "PlacementRank",
                "SENunitIndicator",
                "ResourcedProvisionIndicator",
                "PlanRes",
                "PlanWPB",
                "PB",
                "OA",
                "DP",
                "CeaseDate",
                "CeaseReason",
            ]
        )

        active_plans = pd.DataFrame(
            columns=[
                "TransferLA",
                "URN",
                "UKPRN",
                "SENSetting",
                "SENSettingOther",
                "PlacementRank",
                "EntryDate",
                "LeavingDate",
                "SENunitIndicator",
                "ResourcedProvisionIndicator",
                "RES",
                "WPB",
                "SENtype",
                "SENtypeRank",
                "ReviewMeeting",
                "ReviewOutcome",
                "LastReview",
            ]
        )

        def __init__(self, root):
            self.child_id = 0
            header = root.find("Header")
            self.header = self.create_header(header)
            self.name = None

            children = root.find("Persons")
            self.total_children = len(children)

            for child in children.findall("Person"):
                self.create_child(child)

            self.named_plan = self.named_plan[self.named_plan["StartDate"].notna()].copy()

        def create_header(self, header):
            header_dict = {}
            collection_details = header.find("CollectionDetails")
            collection_elements = ["Collection", "Year", "ReferenceDate"]
            header_dict = get_values(collection_elements, header_dict, collection_details)

            source = header.find("Source")
            source_elements = [
                "SourceLevel",
                "LEA",
                "SoftwareCode",
                "Release",
                "SerialNo",
                "DateTime",
            ]
            header_dict = get_values(source_elements, header_dict, source)

            header_df = pd.DataFrame.from_dict([header_dict])
            return header_df

        def create_child(self, person):
            self.create_person(person)
            self.create_requests(person)

        def create_person(self, child):
            forename = child.find("Forename").text
            surname = child.find("Surname").text
            self.name = f"{forename} {surname}"
            self.child_id += 1
            person_dict = {}
            elements = self.persons.columns
            person_dict = get_values(elements, person_dict, child)
            person_dict["child_id"] = self.child_id

            persons_df = pd.DataFrame.from_dict([person_dict])
            self.persons = pd.concat([self.persons, persons_df], ignore_index=True)

        def create_requests(self, child):
            self.requests_id = 0
            elements = self.requests.columns
            requests_list = []

            requests = child.findall("Requests")
            for request in requests:
                requests_dict = {}
                self.requests_id += 1

                requests_dict = get_values(elements, requests_dict, request)

                requests_dict["child_id"] = self.child_id
                requests_dict["requests_id"] = self.requests_id

                requests_list.append(requests_dict)

                self.create_assessments(request)
                self.create_active_plans(request)

            requests_df = pd.DataFrame(requests_list)
            self.requests = pd.concat([self.requests, requests_df], ignore_index=True)

        def create_assessments(self, request):
            assessment_list = []
            elements = self.assessments.columns
            self.assessment_id = 0

            assessments = request.findall("Assessment")

            for assessment in assessments:

                # assessments
                self.assessment_id += 1
                assessment_dict = {}

                assessment_dict = get_values(elements, assessment_dict, assessment)

                assessment_dict["name"] = self.name
                assessment_dict["child_id"] = self.child_id
                assessment_dict["requests_id"] = self.requests_id
                assessment_dict["assessment_id"] = self.assessment_id

                assessment_list.append(assessment_dict)

                # named_plans
                self.create_named_plan(assessment)

            assessment_df = pd.DataFrame(assessment_list)
            self.assessments = pd.concat(
                [self.assessments, assessment_df], ignore_index=True
            )

        def create_named_plan(self, assessment):

            named_plan_elements = [
                "StartDate",
                "PlanRes",
                "PlanWPB",
                "PB",
                "OA",
                "DP",
                "CeaseDate",
                "CeaseReason",
            ]
            named_plan_dict = {}

            plan_detail_elements = [
                "URN",
                "UKPRN",
                "SENSetting",
                "SENSettingOther",
                "PlacementRank",
                "SENunitIndicator",
                "ResourcedProvisionIndicator",
            ]

            named_plan_locs = assessment.find("NamedPlan")
            plan_detail_list = []

            if named_plan_locs is not None:
                for plan_detail in named_plan_locs.findall("PlanDetail"):
                    named_plan_dict = get_values(
                        named_plan_elements, named_plan_dict, named_plan_locs
                    )

                    named_plan_dict = get_values(
                        plan_detail_elements, named_plan_dict, plan_detail
                    )
                    named_plan_dict["name"] = self.name
                    named_plan_dict["child_id"] = self.child_id
                    named_plan_dict["requests_id"] = self.requests_id
                    named_plan_dict["assessment_id"] = self.assessment_id

                    plan_detail_list.append(named_plan_dict)

                named_plan_df = pd.DataFrame(plan_detail_list)
                self.named_plan = pd.concat(
                    [self.named_plan, named_plan_df], ignore_index=True
                )

        def create_active_plans(self, request):
            active_plans_list = []

            active_plan_elements = [
                "TransferLA",
                "RES",
                "WPB",
                "ReviewMeeting",
                "ReviewOutcome",
                "LastReview",
                "PhaseTransferDueDate",
                "PhaseTransferFinalDate",
            ]
            placement_detail_elements = [
                "URN",
                "SENSetting",
                "SENSettingOther",
                "PlacementRank",
                "EntryDate",
                "LeavingDate",
                "SENunitIndicator",
                "ResourcedProvisionIndicator",
            ]
            sen_need_elements = ["SENtype", "SENtypeRank"]

            active_plan_locs = request.find("ActivePlans")
            if active_plan_locs is not None:
                placement_detail_locs = active_plan_locs.findall("PlacementDetail")
                sen_need_locs = active_plan_locs.find("SENneed")

                for placement_detail in placement_detail_locs:
                    active_plans_dict = {}
                    active_plans_dict = get_values(
                        active_plan_elements, active_plans_dict, active_plan_locs
                    )
                    active_plans_dict = get_values(
                        placement_detail_elements, active_plans_dict, placement_detail
                    )
                    active_plans_dict = get_values(
                        sen_need_elements, active_plans_dict, sen_need_locs
                    )
                    active_plans_dict["name"] = self.name
                    active_plans_dict["child_id"] = self.child_id
                    active_plans_dict["requests_id"] = self.requests_id

                    active_plans_list.append(active_plans_dict)

                active_plan_df = pd.DataFrame(active_plans_list)
                self.active_plans = pd.concat(
                    [self.active_plans, active_plan_df], ignore_index=True
                )



    def convert_data(_root: ET.Element):
        """Used to make input data python readable.
        Runs XMLtoDF to read in SEN2 XML as a dictionary of dataframes, ready to be passed to DataContainer for cleaning.
        """
        datafiles = XMLtoDF(root)

        return datafiles

    dta = files[0]
    root = ET.fromstring(dta)
    # tree = ET.parse()
    # root = tree.getroot()
    data_files = convert_data(root)

    
    json_out = data_files.header.to_json(orient='records')
    # js.console.log(json_out)

    `)
    const jsonString = pyodide.globals.get("json_out")
    console.log(jsonString)
    $("#download_section").removeClass('d-none');
    $("#submitSpinner").addClass('d-none');

    document.getElementById("downloadBtn").addEventListener("click", () => {

    // Get JSON data from Pyodide
    // const data = JSON.stringify(pyodide.globals.get("json_out"), null, 2);
    const data = JSON.parse(pyodide.globals.get("json_out"))
    // console.log(data);
    // console.log(typeof data);
    // console.log(Array.isArray(data));

    // Get column headers
    const headers = Object.keys(data[0]);

    // Convert JSON to CSV
    const csvRows = [
        headers.join(","),

        ...data.map(row =>
            headers.map(header => {
                const value = row[header] ?? "";

                // Escape quotes and commas
                return `"${String(value).replace(/"/g, '""')}"`;
            }).join(",")
        )
    ];

    const csvString = csvRows.join("\r\n");

    // Create downloadable CSV file
    const blob = new Blob(["\uFEFF", csvString], {
        type: "text/csv;charset=utf-8;"
    });

    // Create temporary download URL
    const url = URL.createObjectURL(blob);

    // Create download link
    const a = document.createElement("a");
    a.href = url;
    a.download = "myData.csv";

    // Trigger download
    a.click();

    // Clean up
    URL.revokeObjectURL(url);

    // function downloadJSONAsCSV(endpoint) {
    //     // Fetch JSON data from the endpoint
    //     fetch(endpoint)
    //         .then(response => response.json())
    //         .then(jsonData => {
    //             // Convert JSON data to CSV
    //             let csvData = jsonToCsv(jsonData.items.data); // Add .items.data
    //             // Create a CSV file and allow the user to download it
    //             let blob = new Blob([csvData], { type: 'text/csv' });
    //             let url = window.URL.createObjectURL(blob);
    //             let a = document.createElement('a');
    //             a.href = url;
    //             a.download = 'data.csv';
    //             document.body.appendChild(a);
    //             a.click();
    //         })
    //         .catch(error => console.error(error));
    // }

    // function jsonToCsv(jsonData) {
    //     let csv = '';
    //     // Get the headers
    //     let headers = Object.keys(jsonData[0]);
    //     csv += headers.join(',') + '\n';
    //     // Add the data
    //     jsonData.forEach(function (row) {
    //         let data = headers.map(header => JSON.stringify(row[header])).join(','); // Add JSON.stringify statement
    //         csv += data + '\n';
    //     });
    //     return csv;
    // }

    // document.getElementById("downloadBtn").addEventListener("click", () => {

    //     // Convert JavaScript object to JSON string
    //     const jsonString = JSON.stringify(pyodide.globals.get("json_out"), null, 2);
    //     console.log(jsonString)        

    //     // Create downloadable file
    //     const blob = new Blob([jsonString], {
    //         type: "application/json"
    //     });

    //     // Create temporary download URL
    //     const url = URL.createObjectURL(blob);

    //     // Create download link
    //     const a = document.createElement("a");
    //     a.href = url;
    //     a.download = "myData.json";

    //     // Trigger download
    //     a.click();

    //     // Clean up
    //     URL.revokeObjectURL(url);

        
    });
}





